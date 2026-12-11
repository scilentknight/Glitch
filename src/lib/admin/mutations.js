import { revalidateTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { HttpError, validation } from "@/lib/api";
import { mail } from "@/lib/orders-inventory";
import { transaction } from "@/lib/orders-payments";
import { adminData, adminPolicy, dropStatus, statusSteps } from "./policies.js";
import { optionKey } from "../variants.js";
import { SECTION_ATTRIBUTE, isSectionAttribute } from "../sections.js";

const conflict = (message) => new HttpError(409, message);
const unavailable = () => new HttpError(405, "This resource is read-only");
const models = {
  categories: "category",
  attributes: "attribute",
  attributeValues: "attributeValue",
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

const pad = (id) => String(id).padStart(5, "0");
const invalid = (field, message) => new HttpError(422, message, { [field]: [message] });

/** Resolve submitted option pairs against the attribute catalog and label each variant.
 * @returns {Promise<Array<{key:string,title:string}>>} */
async function resolveOptions(tx, variants) {
  const valueIds = [...new Set(variants.flatMap((v) => v.options.map((o) => o.valueId)))];
  const values = await tx.attributeValue.findMany({
    where: { id: { in: valueIds } },
    select: {
      id: true,
      value: true,
      attributeId: true,
      attribute: { select: { position: true, name: true } },
    },
  });
  const byId = new Map(values.map((v) => [v.id, v]));
  const keys = new Set();
  return variants.map((v, index) => {
    for (const o of v.options) {
      const value = byId.get(o.valueId);
      if (value && isSectionAttribute(value.attribute.name))
        throw invalid(
          `variants.${index}.options`,
          `Variant ${index + 1}: “${SECTION_ATTRIBUTE}” places products on the homepage and cannot be a variant option.`,
        );
      if (!value || value.attributeId !== o.attributeId)
        throw invalid(
          `variants.${index}.options`,
          `Variant ${index + 1}: an attribute value no longer exists. Reload the attributes.`,
        );
    }
    const key = optionKey(v.options);
    if (keys.has(key))
      throw invalid(`variants.${index}.options`, `Variant ${index + 1}: duplicate combination`);
    keys.add(key);
    const title = [...v.options]
      .map((o) => byId.get(o.valueId))
      .sort((a, b) => a.attribute.position - b.attribute.position || a.attributeId - b.attributeId)
      .map((x) => x.value)
      .join(" / ")
      .slice(0, 255);
    return { key, title };
  });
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
  const labels = await resolveOptions(tx, variants);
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
  } else {
    id = (await tx.product.create({ data, select: { id: true } })).id;
    await tx.product.update({ where: { id }, data: { code: `GLT-${pad(id)}` } });
  }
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
  // Check every revision first and park kept combinations on a temporary key, so
  // combinations can move between existing variants without a uniqueness clash.
  for (const { id: variantId, updatedAt: revision } of variants.filter((x) => x.id)) {
    if (
      !current.some((x) => x.id === variantId) ||
      !revision ||
      !(
        await tx.variant.updateMany({
          where: { id: variantId, productId: id, updatedAt: new Date(revision) },
          data: { optionKey: `tmp-${variantId}` },
        })
      ).count
    )
      throw conflict(stale);
  }
  for (const [index, item] of variants.entries()) {
    const { id: variantId, updatedAt: _revision, options, images: gallery, ...fields } = item;
    const values = {
      ...fields,
      image: fields.image || null,
      optionKey: labels[index].key,
      title: labels[index].title,
    };
    let before = null,
      after;
    if (variantId) {
      before = current.find((x) => x.id === variantId);
      after = await tx.variant.update({ where: { id: variantId }, data: values });
      await tx.variantOption.deleteMany({ where: { variantId } });
      await tx.variantImage.deleteMany({ where: { variantId } });
    } else after = await tx.variant.create({ data: { ...values, productId: id } });
    await tx.variantOption.createMany({
      data: options.map((o) => ({ ...o, variantId: after.id })),
    });
    if (gallery.length)
      await tx.variantImage.createMany({
        data: gallery.map((im, position) => ({ ...im, position, variantId: after.id })),
      });
    await auditStock(tx, after, before, "Product editor");
  }
  await tx.productImage.deleteMany({ where: { productId: id } });
  if (images.length)
    await tx.productImage.createMany({
      data: images.map((im, position) => ({ ...im, position, productId: id })),
    });
  return { id };
}

/** Recompute stored variant labels after a value is renamed or attributes are reordered. */
async function retitle(tx, where) {
  const rows = await tx.variant.findMany({
    where: { options: { some: where } },
    select: {
      id: true,
      options: {
        select: {
          attributeId: true,
          value: { select: { value: true } },
          attribute: { select: { position: true } },
        },
      },
    },
  });
  for (const r of rows) {
    const title = [...r.options]
      .sort((a, b) => a.attribute.position - b.attribute.position || a.attributeId - b.attributeId)
      .map((o) => o.value.value)
      .join(" / ")
      .slice(0, 255);
    await tx.variant.update({ where: { id: r.id }, data: { title } });
  }
}

async function saveCategory(tx, id, v) {
  const { code, ...data } = v;
  data.parentId = data.parentId ?? null;
  data.description = data.description || null;
  data.image = data.image || null;
  data.banner = data.banner || null;
  if (data.parentId) {
    if (id && data.parentId === id)
      throw invalid("parentId", "A category cannot be its own parent");
    // Walk up from the proposed parent; meeting this category would create a cycle.
    let cursor = data.parentId;
    const seen = new Set();
    while (cursor) {
      if (seen.has(cursor)) break;
      seen.add(cursor);
      const node = await tx.category.findUnique({
        where: { id: cursor },
        select: { id: true, parentId: true },
      });
      if (!node) throw invalid("parentId", "The parent category no longer exists");
      if (id && node.parentId === id)
        throw invalid("parentId", "A category cannot be moved under one of its own subcategories");
      cursor = node.parentId;
    }
  }
  const record = id
    ? await tx.category.update({ where: { id }, data, select: { id: true } })
    : await tx.category.create({ data, select: { id: true } });
  await tx.category.update({
    where: { id: record.id },
    data: { code: code || `CAT-${pad(record.id)}` },
  });
  return { id: record.id };
}

async function saveAttribute(tx, id, v) {
  // Collation is case-insensitive, so "size" and "Size" are the same attribute.
  if (await tx.attribute.findFirst({ where: { name: v.name, ...(id ? { id: { not: id } } : {}) } }))
    throw invalid("name", `An attribute named “${v.name}” already exists`);
  if (!id) return tx.attribute.create({ data: v, select: { id: true } });
  const before = await tx.attribute.findUniqueOrThrow({ where: { id } });
  if (isSectionAttribute(before.name) !== isSectionAttribute(v.name)) {
    const busy = isSectionAttribute(before.name)
      ? await tx.productSection.count({ where: { value: { attributeId: id } } })
      : await tx.variantOption.count({ where: { attributeId: id } });
    if (busy)
      throw invalid(
        "name",
        isSectionAttribute(before.name)
          ? "Products are placed in these homepage sections; remove them before renaming."
          : `This attribute is used by variants, so it cannot become “${SECTION_ATTRIBUTE}”.`,
      );
  }
  await tx.attribute.update({ where: { id }, data: v });
  if (before.position !== v.position) await retitle(tx, {});
  return { id };
}

async function saveValue(tx, id, v) {
  if (!(await tx.attribute.findUnique({ where: { id: v.attributeId }, select: { id: true } })))
    throw invalid("attributeId", "Select an existing parent attribute");
  if (
    await tx.attributeValue.findFirst({
      where: { attributeId: v.attributeId, value: v.value, ...(id ? { id: { not: id } } : {}) },
    })
  )
    throw invalid("value", `“${v.value}” already exists under this attribute`);
  if (!id) return tx.attributeValue.create({ data: v, select: { id: true } });
  const before = await tx.attributeValue.findUniqueOrThrow({
    where: { id },
    select: { attributeId: true, value: true, _count: { select: { options: true } } },
  });
  if (before.attributeId !== v.attributeId && before._count.options)
    throw conflict(
      `“${before.value}” is used by ${before._count.options} variant(s); it cannot move to another attribute.`,
    );
  await tx.attributeValue.update({ where: { id }, data: v });
  if (before.value !== v.value) await retitle(tx, { valueId: id });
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
      if (resource === "categories") return saveCategory(tx, id, v);
      if (resource === "attributes") return saveAttribute(tx, id, v);
      if (resource === "attributeValues") return saveValue(tx, id, v);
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
    if (resource === "categories") {
      const c = await prisma.category.findUnique({
        where: { id },
        select: { _count: { select: { products: true, children: true } } },
      });
      if (c?._count.children)
        throw conflict("Move or delete this category's subcategories first.");
      if (c?._count.products)
        throw conflict("Move this category's products first, or hide the category.");
    }
    if (resource === "attributes") {
      const placed = await prisma.productSection.count({ where: { value: { attributeId: id } } });
      if (placed)
        throw conflict(
          `${placed} homepage placement(s) use this attribute. Remove those products from their sections first.`,
        );
      const used = await prisma.variantOption.count({ where: { attributeId: id } });
      if (used)
        throw conflict(
          `This attribute is used by ${used} product variant(s). Remove it from those products first.`,
        );
    }
    if (resource === "attributeValues") {
      const placed = await prisma.productSection.count({ where: { valueId: id } });
      if (placed)
        throw conflict(
          `${placed} product(s) are placed in this homepage section. Remove them from the section first.`,
        );
      const used = await prisma.variantOption.count({ where: { valueId: id } });
      if (used)
        throw conflict(
          `This value is used by ${used} product variant(s). Remove those variants first.`,
        );
    }
    await prisma[models[resource]].delete({ where: { id } });
  } else throw unavailable();
  revalidateTag("catalog");
  return { id };
}
