import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { parse, validation, HttpError } from "@/lib/api";
import { resolveAddress } from "@/lib/address";
import { formValidation,capitalizeName,normalizePhone } from "@/lib/validation/formValidation";

const str = z.string().max(191);
const id = z.number().int().positive();
const profileSchema = z.object({firstName:str,lastName:str,countryCode:str,number:str}).strict();
const addressSchema = z.object({fullName:str,countryCode:str,number:str,provinceId:id,districtId:id,municipalityId:id,ward:id,street:str,landmark:z.string().max(120).optional().nullable()}).strict();
const profileFields = {id:true,firstName:true,lastName:true,email:true,countryCode:true,number:true,phone:true,role:true};
const nameSelect = {select:{name:true}};
const addressFields = {id:true,fullName:true,countryCode:true,number:true,phone:true,street:true,landmark:true,provinceId:true,districtId:true,municipalityId:true,ward:true,province:nameSelect,district:nameSelect,municipality:{select:{name:true,municipalityType:true,wardCount:true}}};

/** Update contact details without changing the mailbox used for authentication.
 * @param {number} userId @param {object} input */
export async function saveProfile(userId,input) {
  const raw=parse(profileSchema,input);
  const data={...raw,firstName:capitalizeName(raw.firstName),lastName:capitalizeName(raw.lastName)};
  const existing=await prisma.user.findUniqueOrThrow({where:{id:userId},select:{email:true}});
  validation(formValidation.profile.validate({...data,email:existing.email}));
  try {return await prisma.user.update({where:{id:userId},data:{...data,phone:normalizePhone(data.countryCode,data.number)},select:profileFields});}
  catch(e){if(e.code==="P2002")throw new HttpError(422,"Phone number is already registered.",{number:["Phone number is already registered."]}); throw e;}
}

/** List saved shipping addresses, scoped to the signed-in user. @param {number} userId */
export function addresses(userId,page=1) {
  return prisma.address.findMany({where:{userId},select:addressFields,orderBy:{id:"desc"},take:25,skip:(page-1)*25});
}

/** Validate against current delivery reference rows before saving.
 * @param {number} userId @param {object} input @param {number|null} addressId */
export async function saveAddress(userId,input,addressId=null) {
  const raw=parse(addressSchema,input);
  const {data}=await resolveAddress({...raw,fullName:capitalizeName(raw.fullName),landmark:raw.landmark ?? ""});
  const record={...data,fullName:capitalizeName(raw.fullName),countryCode:raw.countryCode,number:raw.number,phone:normalizePhone(raw.countryCode,raw.number)};
  if(!addressId)return prisma.address.create({data:{...record,userId},select:addressFields});
  const changed=await prisma.address.updateMany({where:{id:addressId,userId},data:record});
  if(!changed.count)throw new HttpError(404,"Saved address not found.");
  return prisma.address.findFirstOrThrow({where:{id:addressId,userId},select:addressFields});
}

/** @param {number} userId @param {number} addressId */
export async function deleteAddress(userId,addressId) {
  if(!(await prisma.address.deleteMany({where:{id:addressId,userId}})).count) throw new HttpError(404,"Saved address not found.");
}

/** Return a page of published products from a personal wishlist. @param {number} userId @param {number} page */
export async function wishlist(userId,page) {
  const rows=await prisma.wishlist.findMany({where:{userId,product:{status:"ACTIVE",deletedAt:null,category:{visible:true}}},orderBy:[{createdAt:"desc"},{productId:"desc"}],take:25,skip:(page-1)*25,select:{product:{select:{id:true,slug:true,name:true,images:{orderBy:{position:"asc"},take:1,select:{url:true,alt:true}},variants:{orderBy:{price:"asc"},take:1,select:{price:true}}}}}});
  return rows.map(({product})=>product);
}

/** Idempotent add/remove. @param {number} userId @param {object} body @param {boolean} add */
export async function setWish(userId,body,add) {
  const {productId}=parse(z.object({productId:id}).strict(),body);
  const key={userId,productId};
  if(!add){await prisma.wishlist.deleteMany({where:key}); return;}
  if(!await prisma.product.findFirst({where:{id:productId,deletedAt:null,status:"ACTIVE",category:{visible:true}},select:{id:true}}))throw new HttpError(404,"Product not found.");
  await prisma.wishlist.upsert({where:{userId_productId:key},create:key,update:{}});
}
/** Parse a request's bounded page number. @param {Request} req */
export const pageParam = req => parse(z.coerce.number().int().min(1).max(10000),new URL(req.url).searchParams.get("page") ?? 1);
export const pathId = value => parse(z.coerce.number().int().positive(),value);
