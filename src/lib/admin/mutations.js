import { revalidateTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { HttpError, validation } from "@/lib/api";
import { mail } from "@/lib/orders-inventory";
import { transaction } from "@/lib/orders-payments";
import { adminData, adminPolicy, dropStatus, statusSteps } from "./policies.js";

const conflict = (message) => new HttpError(409, message);
const unavailable = () => new HttpError(405, "This resource is read-only");
const models = {
  categories: "category",
  sections: "homeSection",
  banners: "banner",
  drops: "drop",
};
const stale = "This record changed in another session. Reload before saving.";

/** Audit stock edits and queue an alert on crossing the SKU's threshold. @param {object} tx @param {object} v @param {object|null} before @param {string} reason */
export async function auditStock(tx, v, before, reason) {
  const delta = v.stock - (before?.stock || 0);
  if (delta) await tx.stockMovement.create({ data: { variantId: v.id, delta, reason } });
  if (v.stock <= v.lowStockThreshold && (!before || before.stock > before.lowStockThreshold)) {
    const admins = await tx.user.findMany({
      where: { role: "ADMIN", deletedAt: null, isVerified: true },
      select: { id: true, email: true },
    });
    for (const u of admins)
      await mail(
        tx,
        `low:${v.id}:${v.updatedAt.getTime()}:${u.id}`,
        u.email,
        `GLITCH / Low stock: ${v.sku}`,
        `${v.sku} has ${v.stock} units remaining (alert threshold ${v.lowStockThreshold}).`,
      );
  }
}

async function saveProduct(tx, id, v) {
  const { images, variants, updatedAt, ...data } = v;
  const category = await tx.category.findUnique({
    where: { id: data.categoryId },
    select: { id: true },
  });
  if (!category)
    throw new HttpError(422, "Category no longer exists", {
      categoryId: ["Select an existing category"],
    });
  if (id) {
    if (
      !updatedAt ||
      !(
        await tx.product.updateMany({
          where: { id, deletedAt: null, updatedAt: new Date(updatedAt) },
          data,
        })
      ).count
    )
      throw conflict(stale);
  } else id = (await tx.product.create({ data, select: { id: true } })).id;
  const current = await tx.variant.findMany({ where: { productId: id } });
  const keep = new Set(variants.map((x) => x.id).filter(Boolean));
  if (keep.size !== variants.filter((x) => x.id).length) throw conflict("Duplicate variant ID");
  for (const old of current.filter((x) => !keep.has(x.id))) {
    const refs = await tx.variant.findUnique({
      where: { id: old.id },
      select: { _count: { select: { orderItems: true, cartItems: true, movements: true } } },
    });
    if (Object.values(refs._count).some(Boolean))
      throw conflict(
        `SKU ${old.sku} has history. Keep it with stock zero, or archive the product.`,
      );
    await tx.variant.delete({ where: { id: old.id } });
  }
  for (const { id: variantId, updatedAt: revision, ...item } of variants) {
    let before = null,
      after;
    if (variantId) {
      before = current.find((x) => x.id === variantId);
      if (
        !before ||
        !revision ||
        !(
          await tx.variant.updateMany({
            where: { id: variantId, productId: id, updatedAt: new Date(revision) },
            data: item,
          })
        ).count
      )
        throw conflict(stale);
      after = await tx.variant.findUniqueOrThrow({ where: { id: variantId } });
    } else after = await tx.variant.create({ data: { ...item, productId: id } });
    await auditStock(tx, after, before, "Product editor");
  }
  await tx.productImage.deleteMany({ where: { productId: id } });
  if (images.length)
    await tx.productImage.createMany({
      data: images.map((im, position) => ({ ...im, position, productId: id })),
    });
  return { id };
}

export async function changeOrder(tx, id, v) {
  // Use the same lock order as capture/refund so a shipment cannot race a reversal.
  await tx.$queryRaw`SELECT id FROM \`Order\` WHERE id = ${id} FOR UPDATE`;
  const order = await tx.order.findUniqueOrThrow({
    where: { id },
    select: {
      id: true,
      number: true,
      email: true,
      status: true,
      payments: { select: { provider: true, status: true } },
      items: { select: { variantId: true, quantity: true } },
    },
  });
  if (order.status !== v.expectedStatus) throw conflict(stale);
  if (!statusSteps[order.status]?.includes(v.status))
    throw conflict("That transition requires a verified payment decision or is out of sequence.");
  if (order.payments.some((p) => p.status === "REFUNDING"))
    throw conflict("A refund is in progress. Reconcile payment before fulfillment.");
  if (
    v.status === "CANCELLED" &&
    !order.payments.some((p) => p.provider === "COD" && p.status === "DUE")
  )
    throw conflict("Refund this electronic payment through its provider before cancelling.");
  const changed = await tx.order.updateMany({
    where: { id, status: order.status },
    data: { status: v.status },
  });
  if (!changed.count) throw conflict(stale);
  if (v.status === "CANCELLED") {
    // Restore only the outstanding stock debits. Also works with a reserved order
    // that was already released before this operator opened the detail screen.
    await tx.payment.updateMany({
      where: { orderId: id, provider: "COD", status: "DUE" },
      data: { status: "VOID" },
    });
    const debits = await tx.stockMovement.groupBy({
      by: ["variantId"],
      where: { orderId: id },
      _sum: { delta: true },
      orderBy: { variantId: "asc" },
    });
    for (const entry of debits) {
      const restore = -(entry._sum.delta || 0);
      if (restore > 0) {
        await tx.variant.update({
          where: { id: entry.variantId },
          data: { stock: { increment: restore } },
        });
        await tx.stockMovement.create({
          data: {
            orderId: id,
            variantId: entry.variantId,
            delta: restore,
            reason: "COD cancellation",
          },
        });
      }
    }
  }
  if (v.status === "DELIVERED")
    await tx.payment.updateMany({
      where: { orderId: id, provider: "COD", status: "DUE" },
      data: { status: "PAID" },
    });
  const event = await tx.orderEvent.create({
    data: { orderId: id, status: v.status, note: v.note || null },
  });
  await mail(
    tx,
    `order-status:${event.id}`,
    order.email,
    `GLITCH / ${order.number} is ${v.status.toLowerCase()}`,
    `Order ${order.number} is now ${v.status.toLowerCase()}.${v.note ? `\n${v.note}` : ""}`,
  );
  return { id, status: v.status };
}

/** Apply one role-authorized write with input whitelisting and rollback. @param {string} resource @param {number|null} id @param {object} input */
export async function saveAdmin(resource, id, input) {
  if (
    !["products", "inventory", "orders", ...Object.keys(models)].includes(resource) ||
    (!id && ["orders", "inventory"].includes(resource))
  )
    throw unavailable();
  validation(adminPolicy(resource).validate(input));
  const v = adminData(resource, input);
  if (resource === "orders") {
    const updated = await transaction((tx) => changeOrder(tx, id, v));
    revalidateTag("catalog");
    return updated;
  }
  const record = await prisma.$transaction(
    async (tx) => {
      if (resource === "products") return saveProduct(tx, id, v);
      if (resource === "inventory") {
        const before = await tx.variant.findUniqueOrThrow({ where: { id } });
        const { stock, lowStockThreshold } = v;
        if (
          !(
            await tx.variant.updateMany({
              where: { id, updatedAt: new Date(v.updatedAt) },
              data: { stock, lowStockThreshold },
            })
          ).count
        )
          throw conflict(stale);
        const after = await tx.variant.findUniqueOrThrow({ where: { id } });
        await auditStock(tx, after, before, v.reason);
        return { id };
      }
      if (resource === "drops") {
        const { productIds, ...data } = v;
        const ids = [...new Set(productIds)];
        if (
          ids.length !== (await tx.product.count({ where: { id: { in: ids }, deletedAt: null } }))
        )
          throw new HttpError(422, "Unknown product", {
            productIds: ["One or more products no longer exist"],
          });
        const values = {
          ...data,
          status: dropStatus(data),
          startsAt: new Date(data.startsAt),
          endsAt: data.endsAt ? new Date(data.endsAt) : null,
        };
        const drop = id
          ? await tx.drop.update({ where: { id }, data: values })
          : await tx.drop.create({ data: values });
        await tx.dropProduct.deleteMany({ where: { dropId: drop.id } });
        if (ids.length)
          await tx.dropProduct.createMany({
            data: ids.map((productId) => ({ dropId: drop.id, productId })),
          });
        return { id: drop.id };
      }
      return id
        ? tx[models[resource]].update({ where: { id }, data: v, select: { id: true } })
        : tx[models[resource]].create({ data: v, select: { id: true } });
    },
    { timeout: 30000 },
  );
  revalidateTag("catalog");
  return record;
}

/** Remove unused resources; archive products and preserve existing orders. @param {string} resource @param {number} id */
export async function removeAdmin(resource, id) {
  if (resource === "products")
    await prisma.product.update({
      where: { id },
      data: { deletedAt: new Date(), status: "ARCHIVED" },
    });
  else if (Object.hasOwn(models, resource)) {
    if (resource === "categories" && (await prisma.product.count({ where: { categoryId: id } })))
      throw conflict("Move this category's products first, or hide the category.");
    await prisma[models[resource]].delete({ where: { id } });
  } else throw unavailable();
  revalidateTag("catalog");
  return { id };
}
