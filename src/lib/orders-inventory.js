import { Prisma } from "@prisma/client";
import { env } from "./env.js";
import { HttpError } from "./api.js";
import { reachable } from "./tree.js";

const holdMs = 15 * 60 * 1000;

/** Serialize checkouts touching the same variants, in stable lock order.
 * Pending order lines hold inventory briefly without falsely recording a sale.
 * @param {Object} tx Prisma READ COMMITTED transaction @param {object[]} items
 * @param {number} [exclude] Order being settled @returns {Promise<Map>}
 */
export async function lockedInventory(tx, items, exclude) {
  const ids = [...new Set(items.map((i) => i.variantId))].sort((a,b)=>a-b);
  await tx.$queryRaw`SELECT id FROM Variant WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`;
  const variants = await tx.variant.findMany({where:{id:{in:ids}},select:{
    id:true,title:true,color:true,size:true,sku:true,price:true,stock:true,lowStockThreshold:true,
    product:{select:{name:true,status:true,deletedAt:true,category:{select:{id:true,visible:true,parentId:true}},
      drops:{where:{drop:{enabled:true}},select:{drop:{select:{startsAt:true,endsAt:true}}}}}},
  }});
  const held = await tx.orderItem.groupBy({by:["variantId"],where:{variantId:{in:ids},order:{
    status:"PENDING_PAYMENT",updatedAt:{gt:new Date(Date.now()-holdMs)},...(exclude ? {id:{not:exclude}} : {}),
  }},_sum:{quantity:true}});
  const holds = new Map(held.map((v)=>[v.variantId,v._sum.quantity]));
  // A hidden ancestor hides the whole branch, so treat nested categories as hidden too.
  if (variants.some((v)=>v.product?.category?.parentId)) {
    const tree = await tx.category.findMany({select:{id:true,parentId:true,visible:true}});
    const open = new Set(reachable(tree).map((c)=>c.id));
    for (const v of variants) {
      const c = v.product?.category;
      if (c?.parentId && !open.has(c.id)) c.visible = false;
    }
  }
  return new Map(variants.map((v)=>[v.id,{...v,available:v.stock-(holds.get(v.id)||0)}]));
}

/** Enqueue email in the same commit as the underlying order/ledger event. */
export async function mail(tx,key,email,subject,text) {
  await tx.mailJob.upsert({where:{key},create:{key,email,subject:subject.slice(0,191),text},update:{}});
}

async function alertStaff(tx,key,subject,text) {
  const admins=await tx.user.findMany({where:{role:"ADMIN",deletedAt:null,isVerified:true},select:{id:true,email:true}});
  if(!admins.length)return mail(tx,key,env.MAIL_FROM_ADDRESS,subject,text);
  for(const admin of admins) await mail(tx,`${key}:${admin.id}`,admin.email,subject,text);
}

/** Apply an authenticated gateway result while holding the order row lock. Duplicate
 * and late captures are retained for finance even when fulfillment is impossible.
 * @param {Object} tx @param {Object} attempt @param {Object} order @param {Object} result
 * @returns {Promise<string>} Fresh order status
 */
export async function recordCapture(tx,attempt,order,result) {
  const cod = result.state === "DUE";
  if ((cod && attempt.provider !== "COD") || (!cod && result.state !== "PAID") ||
    (attempt.provider === "COD" && !cod) || attempt.amount !== order.total)
    throw new HttpError(409,"Settlement amount or payment method is inconsistent.");
  if (["PAID","DUE","EXCESS","PAID_REVIEW","REFUNDED","REFUNDING"].includes(attempt.status)) return order.status;
  const paymentData = {raw:result.raw,refId:result.refId ?? null};
  if (order.status !== "PENDING_PAYMENT" || await tx.payment.findFirst({
    where:{orderId:order.id,id:{not:attempt.id},status:{in:["PAID_REVIEW","REFUNDING","PAID"]}},select:{id:true},
  })) {
    if (!cod) {
      await tx.payment.update({where:{id:attempt.id},data:{...paymentData,status:"EXCESS"}});
      await alertStaff(tx,`excess:${attempt.id}`,`Additional capture on ${order.number}`,
        `Transaction ${attempt.transactionUuid} was also captured. Review it for a refund; no additional stock was decremented.`);
    }
    return order.status;
  }
  const inventory = await lockedInventory(tx,order.items,order.id);
  const unavailable = order.items.find((line)=>(inventory.get(line.variantId)?.available ?? 0)<line.quantity);
  if (unavailable) {
    if (cod) throw new HttpError(409,`${unavailable.sku} is no longer available in this quantity.`);
    await tx.payment.update({where:{id:attempt.id},data:{...paymentData,status:"PAID_REVIEW"}});
    await tx.orderEvent.create({data:{orderId:order.id,status:order.status,note:"Payment received; availability changed. Our team will contact you. Do not pay again."}});
    await alertStaff(tx,`short:${attempt.id}`,`Paid order needs review: ${order.number}`,
      `The gateway captured payment after the stock hold expired. Reconcile or refund ${attempt.transactionUuid}.`);
    await mail(tx,`short-customer:${attempt.id}`,order.email,`Payment received: ${order.number}`,
      "Your payment was received after available stock changed. We are reviewing your order; please do not pay again.");
    return order.status;
  }
  for (const line of order.items) {
    const variant = inventory.get(line.variantId);
    const debited = await tx.variant.updateMany({where:{id:line.variantId,stock:{gte:line.quantity}},data:{stock:{decrement:line.quantity}}});
    if (debited.count !== 1) throw new HttpError(409,"Inventory changed. Reconcile this payment.");
    await tx.stockMovement.create({data:{variantId:line.variantId,orderId:order.id,delta:-line.quantity,reason:"SALE"}});
    if (variant.stock > variant.lowStockThreshold && variant.stock-line.quantity <= variant.lowStockThreshold)
      await alertStaff(tx,`low:${order.id}:${line.variantId}`,`Low stock: ${line.sku}`,
        `${line.sku} has ${variant.stock-line.quantity} units remaining after ${order.number}.`);
  }
  await tx.payment.update({where:{id:attempt.id},data:{...paymentData,status:cod?"DUE":"PAID"}});
  await tx.order.update({where:{id:order.id},data:{status:"CONFIRMED",events:{create:{status:"CONFIRMED",note:cod?"Cash due on delivery.":"Payment verified."}}}});
  await mail(tx,`confirmed:${order.id}`,order.email,`GLITCH order ${order.number} confirmed`,
    `Your order is confirmed.\n${order.items.map((i)=>`${i.quantity} × ${i.name} (${i.sku})`).join("\n")}\nTotal: Rs. ${(order.total/100).toFixed(2)}. ${cod?"Pay on delivery.":"Paid."}`);
  return "CONFIRMED";
}
