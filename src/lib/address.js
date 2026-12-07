import { unstable_cache } from "next/cache";
import { z } from "zod";
import { prisma } from "./prisma.js";
import { parse,validation } from "./api.js";
import { formValidation,capitalizeName,normalizePhone } from "@/lib/validation/formValidation";

const places={
  provinces:["province",null,{id:true,name:true}],
  districts:["district","provinceId",{id:true,name:true,provinceId:true}],
  municipalities:["municipality","districtId",{id:true,name:true,districtId:true,municipalityType:true,wardCount:true}]
};
const rows=unstable_cache(async(key,parent)=>{
  const [model,fk,select]=places[key];
  return prisma[model].findMany({where:fk?{[fk]:parent}:{},select,orderBy:{name:"asc"}});
},["delivery-reference-v1"],{revalidate:86400,tags:["address-book"]});

/** Level-at-a-time, cacheable delivery reference lookup. @param {string} key @param {Request} request */
export async function addressResponse(key,request){
  const fk=places[key][1];
  const id=fk?parse(z.coerce.number().int().positive(),new URL(request.url).searchParams.get(fk)):null;
  return Response.json(await rows(key,id),{headers:{"Cache-Control":"public, s-maxage=86400, stale-while-revalidate=86400"}});
}
/** Resolve independent database records so even valid-but-mismatched IDs fail policy checks.
 * @param {object} input Contact and address fields @returns {Promise<{data:object,snapshot:object}>} */
export async function resolveAddress(input){
  const value={...input,fullName:capitalizeName(input.fullName)};
  const keys=["province","district","municipality"];
  const records=await Promise.all(keys.map(k=>{
    const id=Number(value[k+"Id"]);return Number.isSafeInteger(id)&&id>0?prisma[k].findUnique({where:{id}}):null;
  }));
  const context=Object.fromEntries(keys.map((k,i)=>[k,records[i]]));
  validation(formValidation.address.validate(value,context));
  const data={provinceId:records[0].id,districtId:records[1].id,municipalityId:records[2].id,ward:Number(value.ward),street:value.street.trim(),landmark:value.landmark?.trim()||null,fullName:value.fullName,countryCode:value.countryCode,number:value.number,phone:normalizePhone(value.countryCode,value.number)};
  return {data,snapshot:{...data,province:records[0].name,district:records[1].name,municipality:records[2].name,country:"Nepal"}};
}
