import { randomBytes } from "node:crypto";
import { prisma } from "./prisma.js";
import { HttpError } from "./api.js";
import { env } from "./env.js";
import { provider } from "./payments/index.js";
import { GatewayError } from "./payments/protocol.js";
import { lockedInventory, mail, recordCapture } from "./orders-inventory.js";

const finalStates = ["DUE","PAID","EXCESS","PAID_REVIEW","REFUNDED","FAILED","INIT_FAILED"];
const attemptInclude = {order:{select:{id:true,number:true,total:true,status:true}}};

/** Re-try only database transactions aborted by a deadlock, never network side effects. */
export async function transaction(fn) {
  for (let i=0;;i++) {
    try {return await prisma.$transaction(fn,{isolationLevel:"ReadCommitted",timeout:20000});}
    catch(e){if (e.code !== "P2034" || i >= 2) throw e;}
  }
}
async function lock(tx,id) {
  await tx.$queryRaw`SELECT id FROM \`Order\` WHERE id = ${id} FOR UPDATE`;
  return tx.order.findUniqueOrThrow({where:{id},include:{items:{orderBy:{variantId:"asc"}}}});
}
async function callGateway(fn) {
  try {return await fn();} catch(e){if(e instanceof GatewayError)throw new HttpError(e.status,e.message);throw e;}
}
export function ensureProvider(name) {
  try{return provider(name);}catch(e){if(e instanceof GatewayError)throw new HttpError(e.status,e.message);throw e;}
}

async function recordRefund(tx,attempt,order,raw,refId) {
  if(attempt.status==="REFUNDED")return order.status;
  const original=attempt.status==="REFUNDING"?attempt.raw?.previousStatus:attempt.status;
  await tx.payment.update({where:{id:attempt.id},data:{status:"REFUNDED",refId:refId ?? attempt.refId,raw:{verification:attempt.raw ?? null,refund:raw}}});
  // Only the capture that confirmed the order owns its stock debit. A fully
  // reversed attempt never seen as paid here is also not a local stock sale.
  if(original!=="PAID" && original!=="PAID_REVIEW")return order.status;
  if (["CONFIRMED","PACKED"].includes(order.status)) {
    for (const line of order.items) {
      await tx.variant.update({where:{id:line.variantId},data:{stock:{increment:line.quantity}}});
      await tx.stockMovement.create({data:{variantId:line.variantId,orderId:order.id,delta:line.quantity,reason:"REFUND"}});
    }
  }
  await tx.order.update({where:{id:order.id},data:{status:"REFUNDED",events:{create:{status:"REFUNDED",note:"Full refund verified by the payment gateway."}}}});
  await mail(tx,`refund:${attempt.id}`,order.email,`Refund confirmed: ${order.number}`,`A refund of Rs. ${(attempt.amount/100).toFixed(2)} has been issued.`);
  return "REFUNDED";
}

/** Re-query the stored attempt; query-string status/amount never authorizes payment.
 * @param {Object} attempt Persisted attempt @param {Object} [callback] Provider return parameters
 * @returns {Promise<{status:string,state:string,raw?:Object}>}
 */
export async function reconcile(attempt,callback) {
  if (attempt.provider==="COD")throw new HttpError(400,"Cash on delivery has no gateway callback.");
  if (attempt.status==="REFUNDED")return {status:attempt.order.status,state:"REFUNDED"};
  const result = await callGateway(()=>ensureProvider(attempt.provider).verify(attempt,callback));
  const status = await transaction(async tx=>{
    const order = await lock(tx,attempt.orderId);
    const current = await tx.payment.findUniqueOrThrow({where:{id:attempt.id}});
    if(current.amount!==order.total)throw new HttpError(409,"Order and payment totals disagree.");
    if(result.refId && current.refId && result.refId!==current.refId)throw new HttpError(409,"Gateway reference changed.");
    if(result.state==="REFUNDED")return recordRefund(tx,current,order,result.raw,result.refId);
    if(result.state==="PAID")return recordCapture(tx,current,order,result);
    if (!finalStates.includes(current.status) && current.status!=="REFUNDING" && current.status!=="SUPERSEDED")
      await tx.payment.update({where:{id:current.id},data:{status:result.state,raw:{action:current.raw?.action ?? null,lookup:result.raw}}});
    return order.status;
  });
  return {status,state:result.state,raw:result.raw};
}

/** Disambiguate payment before offering a different method. Never trust a browser's failure flag. */
async function canReplace(previous,method) {
  if (["FAILED","INIT_FAILED","SUPERSEDED","REFUNDED"].includes(previous.status))return true;
  if (previous.status==="STARTING") {
    if (Date.now()-previous.updatedAt.getTime()>120000)return true;
    throw new HttpError(409,"The previous attempt is starting. Check again in a moment.");
  }
  const result=await reconcile(previous);
  if(result.state==="PAID")return false;
  if(result.state==="REFUNDED")return result.status==="PENDING_PAYMENT";
  if(result.state==="FAILED" || (previous.provider==="ESEWA" && result.raw?.lookup?.status==="NOT_FOUND"))return true;
  if(previous.provider===method && previous.provider==="KHALTI" && result.raw?.status==="Initiated" && previous.raw?.action)
    return previous.raw.action;
  throw new HttpError(409,"The gateway has not ruled out a charge. Recheck this payment before switching methods.");
}

/** Start/resume checkout. A short-lived STARTING claim prevents double initiation.
 * @param {Object} order @param {string} method @param {boolean} [retry]
 * @returns {Promise<{number:string,status:string,action:Object}>}
 */
export async function startPayment(order,method,retry=false) {
  const receipt = (status,action={type:"complete"})=>({number:order.number,status,action});
  const previous = await prisma.payment.findFirst({where:{orderId:order.id},include:attemptInclude,orderBy:{id:"desc"}});
  const status=previous?.order.status ?? order.status;
  if(status!=="PENDING_PAYMENT")return receipt(status);
  if(previous && await prisma.payment.count({where:{orderId:order.id,status:{in:["PAID_REVIEW","REFUNDING","PAID"]}}}))
    throw new HttpError(409,"A payment was already received. Do not pay again.");
  const gateway = ensureProvider(method);
  if(previous && !retry) {
    if(previous.status==="PENDING" && previous.provider===method && previous.raw?.action)
      return receipt(status,previous.raw.action);
    // Replaying the original checkout must never silently open a second payment.
    const url=new URL(`/order/${order.number}`,env.NEXT_PUBLIC_APP_URL);
    url.searchParams.set("payment",["FAILED","INIT_FAILED"].includes(previous.status)?"failed":"pending");
    return receipt(status,{type:"redirect",url:url.href});
  }
  const replacement=previous ? await canReplace(previous,method) : true;
  if(typeof replacement==="object")return receipt(status,replacement);
  if(!replacement) {
    const fresh=await prisma.order.findUniqueOrThrow({where:{id:order.id},select:{status:true}});
    if(fresh.status==="PENDING_PAYMENT")throw new HttpError(409,"Payment received; fulfillment is under review.");
    return receipt(fresh.status);
  }
  const claim=await transaction(async tx=>{
    const fresh=await lock(tx,order.id);
    if(fresh.status!=="PENDING_PAYMENT")return {done:fresh.status};
    if(await tx.payment.count({where:{orderId:order.id,status:{in:["PAID_REVIEW","PAID","REFUNDING"]}}}))
      throw new HttpError(409,"Payment already received. Do not pay again.");
    const last=await tx.payment.findFirst({where:{orderId:order.id},orderBy:{id:"desc"}});
    if(last?.id!==previous?.id)throw new HttpError(409,"Another attempt is already in progress.");
    if(method!=="COD"){
      const inventory=await lockedInventory(tx,fresh.items,fresh.id);
      if(fresh.items.some(i=>(inventory.get(i.variantId)?.available ?? 0)<i.quantity))
        throw new HttpError(409,"This order is no longer available in the requested quantities.");
      // Reacquire a hold for a new attempt on an old order, under variant locks.
      await tx.order.update({where:{id:fresh.id},data:{updatedAt:new Date()}});
    }
    if(last && !["FAILED","INIT_FAILED","REFUNDED"].includes(last.status))
      await tx.payment.update({where:{id:last.id},data:{status:"SUPERSEDED"}});
    const attempt=await tx.payment.create({data:{orderId:order.id,amount:fresh.total,provider:method,transactionUuid:randomBytes(10).toString("hex"),status:"STARTING"},include:attemptInclude});
    if(method==="COD"){
      const {action}=await gateway.initiate(attempt);
      return {done:await recordCapture(tx,attempt,fresh,await gateway.verify(attempt)),action};
    }
    return {attempt};
  });
  if(claim.done)return receipt(claim.done,claim.action);
  let initialized;
  try{initialized=await callGateway(()=>gateway.initiate(claim.attempt));}
  catch(e){
    await prisma.payment.updateMany({where:{id:claim.attempt.id,status:"STARTING"},data:{status:"INIT_FAILED"}});
    throw e;
  }
  const saved=await prisma.payment.updateMany({where:{id:claim.attempt.id,status:"STARTING"},data:{
    status:"PENDING",gatewayId:initialized.gatewayId,raw:{action:initialized.action},
  }});
  if(saved.count!==1)throw new HttpError(409,"Payment attempt changed. Reload the order before continuing.");
  return receipt(order.status,initialized.action);
}

/** Process a return by the provider-specific attempt identifier, never by order number alone. */
export async function callbackPayment(name,query) {
  const id = name==="ESEWA" ? query.attempt : name==="KHALTI" ? query.purchase_order_id : query.TXNID;
  if(typeof id!=="string" || !/^[0-9a-f]{20}$/.test(id))throw new HttpError(400,"Missing or invalid payment attempt.");
  const attempt=await prisma.payment.findUnique({where:{transactionUuid:id},include:attemptInclude});
  if(!attempt || attempt.provider!==name || name==="COD")throw new HttpError(404,"Unknown payment attempt.");
  try {
    const {state}=await reconcile(attempt,query);
    return {number:attempt.order.number,result:state.toLowerCase()};
  } catch(e) {
    if(e instanceof HttpError && [400,502,503].includes(e.status))return {number:attempt.order.number,result:e.status===400?"invalid":"pending"};
    throw e;
  }
}

/** Fully refund one captured attempt. A timeout is indeterminate: never repeat a charge reversal blindly. */
export async function refundPayment(number,transactionUuid,mobile) {
  const attempt=await prisma.payment.findFirst({where:{transactionUuid,order:{number}},include:attemptInclude});
  if(!attempt)throw new HttpError(404,"Payment not found.");
  if(attempt.status==="REFUNDED")return {number,status:"REFUNDED"};
  if(attempt.provider==="COD" && attempt.status!=="PAID")throw new HttpError(409,"No cash collection has been recorded to refund.");
  if(attempt.provider==="ESEWA" && ["PAID","EXCESS","PAID_REVIEW"].includes(attempt.status)){
    const result=await reconcile(attempt);
    if(result.state==="REFUNDED")return {number,status:"REFUNDED"};
  }
  if(attempt.provider!=="KHALTI")throw new HttpError(405,"This provider requires a merchant-assisted refund.");
  if(attempt.status==="REFUNDING") {
    const result=await reconcile(attempt);
    if(result.state==="REFUNDED")return {number,status:"REFUNDED"};
    throw new HttpError(409,"A refund is awaiting reconciliation. Check the merchant dashboard.");
  }
  if(!["PAID","EXCESS","PAID_REVIEW"].includes(attempt.status))throw new HttpError(409,"Payment is not refundable.");
  if(!attempt.refId || attempt.amount!==attempt.order.total)throw new HttpError(409,"Captured transaction details are inconsistent.");
  const claimed=await prisma.payment.updateMany({where:{id:attempt.id,status:attempt.status},data:{status:"REFUNDING",raw:{previousStatus:attempt.status,verification:attempt.raw}}});
  if(!claimed.count)throw new HttpError(409,"Payment changed. Reload before refunding.");
  let raw;
  try {raw=await callGateway(()=>ensureProvider(attempt.provider).refund(attempt,{mobile}));}
  catch(e) {
    if(e.status===422 || e.status===503)await prisma.payment.updateMany({where:{id:attempt.id,status:"REFUNDING"},data:{status:attempt.status,raw:attempt.raw}});
    throw e;
  }
  await transaction(async tx=>{
    const order=await lock(tx,attempt.orderId);
    return recordRefund(tx,await tx.payment.findUniqueOrThrow({where:{id:attempt.id}}),order,raw);
  });
  return {number,status:"REFUNDED"};
}
