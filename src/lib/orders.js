import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { env } from "@/lib/env";
import { prisma } from "@/lib/prisma";
import { resolveAddress } from "@/lib/address";
import { currentUser, requireUser } from "@/lib/auth";
import { HttpError, json, parse, validation } from "@/lib/api";
import { clientIp, rateLimit } from "@/lib/rateLimit";
import { formValidation, capitalizeName, normalizeEmail } from "@/lib/validation/formValidation";
import { quote } from "./pricing.js";
import { variantLabel } from "./variants.js";
import { checkoutCapability, guestDigest, matchesGuest } from "./orders-guest.js";
import { lockedInventory } from "./orders-inventory.js";
import { ensureProvider, reconcile, startPayment, transaction } from "./orders-payments.js";

export const methods = z.enum(["COD","ESEWA","KHALTI","CONNECTIPS"]);
export const orderNumber = z.string().regex(/^GL-[A-F0-9]{16}$/);
const id = z.number().int().positive().max(2147483647);
const bodyRule = z.object({
  checkoutKey:z.string().uuid(), contact:z.record(z.unknown()),address:z.record(z.unknown()),
  items:z.array(z.object({variantId:id,quantity:z.number().int().min(1).max(99)})).min(1).max(100),
  shippingMethod:z.enum(["STANDARD","EXPRESS"]),provider:methods,promoCode:z.string().trim().max(32).optional(),
});
const cookieName=(number)=>`glitch_order_${number}`;
const keySelect={id:true,number:true,userId:true,guestTokenHash:true,status:true};
const publicSelect={
  number:true,email:true,createdAt:true,status:true,addressSnapshot:true,shippingMethod:true,subtotal:true,discount:true,shipping:true,total:true,
  items:{select:{variantId:true,name:true,sku:true,color:true,size:true,options:true,quantity:true,price:true}},
  payments:{orderBy:{id:"desc"},take:10,select:{provider:true,status:true,createdAt:true}},
  events:{orderBy:{id:"asc"},select:{status:true,note:true,createdAt:true}},
};
const headers={"Cache-Control":"private, no-store",Vary:"Cookie, Authorization"};
function checkOwner(req,order,user) {
  const secret=req.cookies?.get(cookieName(order?.number))?.value ||
    (req.headers.get("cookie")||"").split(/;\s*/).find(x=>x.startsWith(`${cookieName(order?.number)}=`))?.split("=")[1];
  if(order && ((user && order.userId===user.id) || (!order.userId && matchesGuest(order.guestTokenHash,secret))))return;
  throw new HttpError(404,"Order not found.");
}

/** Authorize a per-order guest capability or authenticated owner before reading PII.
 * @param {Request} req @param {string} number @returns {Promise<Object>}
 */
export async function ownedOrder(req,number) {
  const [user,order]=await Promise.all([currentUser(req),prisma.order.findUnique({where:{number:parse(orderNumber,number)},select:keySelect})]);
  checkOwner(req,order,user);
  return order;
}
function setGuest(response,number,token) {
  if(token)response.cookies.set(cookieName(number),token,{
    httpOnly:true,secure:new URL(env.NEXT_PUBLIC_APP_URL).protocol==="https:",sameSite:"lax",path:"/api/v1",maxAge:90*86400,
  });
  return response;
}
function checkedQuote(subtotal,method,code) {
  try{return quote(subtotal,method,code);}
  catch(e){throw new HttpError(422,e.message,{[e.message.includes("Promo")?"promoCode":"items"]:[e.message]});}
}

/** Place a server-priced order and initiate the selected payment.
 * @param {Request} req @returns {Promise<Response>}
 */
export async function checkout(req) {
  const body=parse(bodyRule,await json(req));
  const user=await currentUser(req);
  await rateLimit(`checkout:${clientIp(req)}`,30,600);
  const previous=await prisma.order.findUnique({where:{checkoutKey:body.checkoutKey},select:keySelect});
  const resume=async previous=>{
    const token=!previous.userId ? checkoutCapability(env.JWT_REFRESH_SECRET,previous.number,body) : null;
    const recovered=matchesGuest(previous.guestTokenHash,token);
    if(!recovered)checkOwner(req,previous,user);
    const last=await prisma.payment.findFirst({where:{orderId:previous.id},orderBy:{id:"desc"},select:{provider:true}});
    const payload=await instructions(previous,last?.provider ?? body.provider);
    return setGuest(NextResponse.json(payload,{headers}),previous.number,recovered?token:null);
  };
  if(previous)return resume(previous);
  ensureProvider(body.provider);
  const contact={fullName:capitalizeName(body.contact.fullName),email:normalizeEmail(body.contact.email),
    countryCode:body.contact.countryCode,number:body.contact.number};
  let errors={...formValidation.contact.validate(contact).errors};
  const email=contact.email;
  if(email.length>191)errors.email=["Email must be at most 191 characters."];
  let address;
  try{address=await resolveAddress({...body.address,...contact});}
  catch(e){if(e.status!==422)throw e;errors={...e.errors,...errors};}
  validation({valid:Object.keys(errors).length===0,errors});
  if(new Set(body.items.map(i=>i.variantId)).size!==body.items.length)throw new HttpError(422,"Duplicate cart lines.",{items:["Combine duplicate variants into one cart line."]});
  checkedQuote(0,body.shippingMethod,body.promoCode);
  const number=`GL-${randomBytes(8).toString("hex").toUpperCase()}`;
  const token=!user?checkoutCapability(env.JWT_REFRESH_SECRET,number,body):null;
  let order,existing;
  try {
    order=await transaction(async tx=>{
      const inventory=await lockedInventory(tx,body.items);
      // Another submission may have won while these variants were locked;
      // its own reservation must not make an identical checkout look sold out.
      existing=await tx.order.findUnique({where:{checkoutKey:body.checkoutKey},select:keySelect});
      if(existing)return existing;
      const now=new Date();
      const lines=body.items.map(line=>{
        const v=inventory.get(line.variantId);
        const releases=v?.product.drops.map(d=>d.drop) ?? [];
        if(!v || v.product.status!=="ACTIVE" || v.product.deletedAt || !v.product.category.visible ||
          (releases.length && releases.every(d=>d.startsAt>now || (d.endsAt && d.endsAt<=now))))
          throw new HttpError(409,"An item in your cart is no longer for sale.");
        if(v.available<line.quantity)throw new HttpError(409,`Not enough stock available for ${v.sku}.`);
        return {...line,name:v.product.name,color:v.color,size:v.size,options:variantLabel(v),sku:v.sku,price:v.price};
      });
      return tx.order.create({data:{
        number,checkoutKey:body.checkoutKey,userId:user?.id,
        guestTokenHash:token?guestDigest(token):null,email,provinceId:address.data.provinceId,districtId:address.data.districtId,
        addressSnapshot:address.snapshot,shippingMethod:body.shippingMethod,...checkedQuote(lines.reduce((sum,i)=>sum+i.price*i.quantity,0),body.shippingMethod,body.promoCode),
        items:{create:lines},events:{create:{status:"PENDING_PAYMENT",note:"Order placed."}},
      },select:keySelect});
    });
  } catch(e) {
    if(e.code==="P2002"){
      const winner=await prisma.order.findUnique({where:{checkoutKey:body.checkoutKey},select:keySelect});
      if(winner)return resume(winner);
    }
    throw e;
  }
  if(existing)return resume(existing);
  return setGuest(NextResponse.json(await instructions(order,body.provider),{status:201,headers}),order.number,token);
}

async function instructions(order,provider) {
  try{return await startPayment(order,provider);}
  catch(e){
    // The order already exists. Always deliver its capability and recovery URL.
    if(!(e instanceof HttpError))throw e;
    return {number:order.number,status:order.status,action:{type:"redirect",url:new URL(`/order/${order.number}?payment=unavailable`,env.NEXT_PUBLIC_APP_URL).href},message:e.message};
  }
}

/** @param {Request} req @param {string} number @returns {Promise<Response>} */
export async function orderDetails(req,number) {
  const {id}=await ownedOrder(req,number);
  return NextResponse.json({order:await prisma.order.findUniqueOrThrow({where:{id},select:publicSelect})},{headers});
}
/** @param {Request} req @returns {Promise<Response>} */
export async function history(req) {
  const user=await requireUser(req);
  const page=parse(z.coerce.number().int().min(1).max(10000),new URL(req.url).searchParams.get("page")??1);
  const where={userId:user.id};
  const [orders,total]=await Promise.all([prisma.order.findMany({where,select:publicSelect,orderBy:{id:"desc"},skip:(page-1)*20,take:20}),prisma.order.count({where})]);
  return NextResponse.json({orders,total,page,pageSize:20},{headers});
}
/** @param {Request} req @returns {Promise<Response>} */
export async function retry(req) {
  const {number,provider}=parse(z.object({number:orderNumber,provider:methods}),await json(req));
  const order=await ownedOrder(req,number);
  await rateLimit(`payment:${number}`,15,600);
  return NextResponse.json(await startPayment(order,provider,true),{headers});
}
/** Look up live status even if the customer never returned from the provider. */
export async function recheck(req) {
  const {number}=parse(z.object({number:orderNumber}),await json(req));
  const order=await ownedOrder(req,number);
  await rateLimit(`recheck:${number}`,20,600);
  const attempt=await prisma.payment.findFirst({where:{orderId:order.id,provider:{not:"COD"},status:{in:["PENDING","REFUNDING","PAID_REVIEW","PAID","EXCESS"]}},include:{order:{select:{number:true,status:true}}},orderBy:{id:"desc"}});
  if(attempt)await reconcile(attempt);
  return orderDetails(req,number);
}
