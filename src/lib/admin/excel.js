import { revalidateTag } from "next/cache";
import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { HttpError } from "@/lib/api";
import { auditStock } from "./mutations.js";
import { extractRows, assessRows } from "./workbook.js";
import { optionTitle } from "../variants.js";

/** Re-read authoritative catalog data on both preview and commit. Import new SKUs only. @param {Buffer} bytes @param {string} filename @param {boolean} commit */
export async function intake(bytes, filename, commit, expectedRevision) {
  let rows;
  try {
    rows = await extractRows(bytes);
  } catch (e) {
    throw new HttpError(422, "Invalid workbook", { file: [e.message.slice(0, 200)] });
  }
  const [categories, products, known, attributes] = await Promise.all([
    prisma.category.findMany({
      where: { slug: { in: [...new Set(rows.map((v) => v.category.slice(0, 191)))] } },
      select: { id: true, slug: true },
    }),
    prisma.product.findMany({
      where: { slug: { in: [...new Set(rows.map((v) => v.slug.slice(0, 191)))] } },
      select: {
        name: true,
        slug: true,
        description: true,
        categoryId: true,
        status: true,
        deletedAt: true,
        variants: { select: { color: true, size: true, optionKey: true } },
      },
    }),
    prisma.variant.findMany({
      where: { sku: { in: rows.map((v) => v.sku.slice(0, 191)) } },
      select: { sku: true },
    }),
    prisma.attribute.findMany({
      select: {
        id: true,
        name: true,
        position: true,
        values: { select: { id: true, value: true } },
      },
    }),
  ]);
  rows = assessRows(rows, categories, products, known, attributes);
  const revision = createHash("sha256")
    .update(bytes)
    .update(JSON.stringify(rows.map((r) => [r.row, r.categoryId, r.errors])))
    .digest("hex");
  if (expectedRevision && expectedRevision !== revision)
    throw new HttpError(409, "The file or catalog has changed. Preview the workbook again.");
  let imported = 0,
    logId = null;
  if (commit) {
    logId = await prisma.$transaction(
      async (tx) => {
        for (const row of rows.filter((v) => !v.errors.length)) {
          const { slug, name, description, categoryId, status, sku, stock, price, options } = row;
          try {
            const product = await tx.product.upsert({
              where: { slug },
              // Adding a child changes the product editor's complete variant set.
              // Invalidate open editors even when this SKU starts at zero stock.
              update: { updatedAt: new Date() },
              create: { slug, name, description, categoryId, status },
            });
            if (
              product.deletedAt ||
              product.name !== name ||
              product.description !== description ||
              product.status !== status ||
              product.categoryId !== categoryId
            )
              throw new HttpError(409, "Product changed after preview.");
            if (!product.code)
              await tx.product.update({
                where: { id: product.id },
                data: { code: `GLT-${String(product.id).padStart(5, "0")}` },
              });
            const v = await tx.variant.create({
              data: {
                productId: product.id,
                sku,
                stock,
                price,
                optionKey: row.optionKey,
                title: optionTitle(options, attributes),
              },
            });
            await tx.variantOption.createMany({
              data: options.map((o) => ({ ...o, variantId: v.id })),
            });
            await auditStock(tx, v, null, "Excel intake");
            imported++;
          } catch (e) {
            // A concurrent edit after this request's validation invalidates the plan:
            // roll back the whole import including its ledger, never leave orphan products.
            if (["P2002", "P2003", "P2034"].includes(e.code))
              throw new HttpError(
                409,
                "The catalog changed during import. Preview this workbook again.",
              );
            throw e;
          }
        }
        const errors = rows
          .filter((v) => v.errors.length)
          .map(({ row, sku, errors }) => ({ row, sku: sku.slice(0, 191), errors }));
        return (
          await tx.uploadLog.create({
            data: { filename, imported, rejected: errors.length, details: errors },
            select: { id: true },
          })
        ).id;
      },
      { timeout: 120000 },
    );
    revalidateTag("catalog");
  }
  return {
    revision,
    rows: rows.map(({ row, sku, name, price, stock, errors }) => ({
      row,
      sku,
      name,
      price,
      stock,
      errors,
    })),
    valid: rows.filter((v) => !v.errors.length).length,
    rejected: rows.filter((v) => v.errors.length).length,
    imported,
    logId,
  };
}
