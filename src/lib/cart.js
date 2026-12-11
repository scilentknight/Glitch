import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { HttpError, parse } from "@/lib/api";
import { variantLabel } from "@/lib/variants";

const line = z.object({
  variantId: z.number().int().positive(),
  quantity: z.number().int().min(0).max(99),
}).strict();
export const mergeCartBody = z.object({ items: z.array(line.extend({quantity:z.number().int().min(1).max(99)})).max(100) }).strict();
export const editCartBody = line;

const visibleProduct = { status: "ACTIVE", deletedAt: null, category: { visible: true } };

/** @param {object} tx Prisma transaction or client. @param {number} userId */
async function lines(tx, userId) {
  const rows = await tx.cartItem.findMany({
    where: { cart: { userId }, variant: { product: visibleProduct } },
    select: {
      quantity: true,
      variant: { select: {
        id: true, sku: true, title: true, color: true, size: true, price: true, stock: true, image: true,
        product: {select: {name:true, slug:true,images:{orderBy:{position:"asc"},take:1,select:{url:true}}}},
      }},
    },
    orderBy: [{createdAt:"asc"},{variantId:"asc"}], take:100,
  });
  return rows.map(({quantity,variant:v}) => ({
    variantId:v.id, quantity, sku:v.sku, color:v.color, size:v.size, options:variantLabel(v), price:v.price, stock:v.stock,
    productName:v.product.name, slug:v.product.slug, image:v.image || (v.product.images[0]?.url ?? ""),
  }));
}

/** Return authoritative current prices and stock for the account's cart. @param {number} userId */
export function getCart(userId) { return lines(prisma,userId); }

/** Serialize concurrent writers on the account row, even before a cart exists.
 * Guest merge uses max(existing, guest) per SKU so page reloads and lost responses
 * never double a quantity. Explicit edits set the absolute desired quantity.
 * @param {number} userId @param {object} input @param {"merge"|"edit"} mode
 * @returns {Promise<Array>} Hydrated cart.
 */
export async function writeCart(userId,input,mode) {
  const entries = mode === "merge" ? parse(mergeCartBody,input).items : [parse(editCartBody,input)];
  return prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM User WHERE id = ${userId} FOR UPDATE`;
    const cart = await tx.cart.upsert({where:{userId},create:{userId},update:{},select:{id:true}});
    const ids = [...new Set(entries.map(row=>row.variantId))];
    const [existing,variants] = await Promise.all([
      tx.cartItem.findMany({where:{cartId:cart.id},select:{variantId:true,quantity:true}}),
      tx.variant.findMany({where:{id:{in:ids},product:visibleProduct},select:{id:true,stock:true}}),
    ]);
    const quantities = new Map(existing.map(row=>[row.variantId,row.quantity]));
    const stock = new Map(variants.map(v=>[v.id,v.stock]));
    for (const {variantId,quantity} of entries) {
      if (!quantity) {
        await tx.cartItem.deleteMany({where:{cartId:cart.id,variantId}});
        quantities.delete(variantId); continue;
      }
      if (!stock.has(variantId)) {
        if (mode === "merge") continue;
        throw new HttpError(409,"This item is no longer available.");
      }
      if (mode === "edit" && quantity > stock.get(variantId)) throw new HttpError(409,`Only ${stock.get(variantId)} available for this size.`);
      const desired = mode === "merge" ? Math.min(stock.get(variantId),Math.max(quantities.get(variantId) ?? 0,quantity)) : quantity;
      if (!desired) continue;
      quantities.set(variantId,desired);
      if(quantities.size>100) throw new HttpError(409,"Your bag can contain up to 100 different items.");
      const key = {cartId:cart.id,variantId};
      await tx.cartItem.upsert({where:{cartId_variantId:key},create:{...key,quantity:desired},update:{quantity:desired}});
    }
    return lines(tx,userId);
  },{isolationLevel:"ReadCommitted",timeout:20000});
}
