import { z } from "zod";
import {readFile} from "node:fs/promises";

const id=z.number().int().positive();
const row=z.object({id,name:z.string().min(1).max(190)}).strict();
export const addressBookSchema=z.object({
  provinces:z.array(row).length(7),
  districts:z.array(row.extend({provinceId:id})).length(77),
  municipalities:z.array(row.extend({districtId:id,municipalityType:z.enum(["METROPOLITAN","SUB_METROPOLITAN","MUNICIPALITY","RURAL_MUNICIPALITY"]),wardCount:id})).length(753)
}).strict().superRefine((data,ctx)=>{
  const indexes={};
  for(const [list,rows] of Object.entries(data)){
    const ids=new Set();
    for(const [i,r] of rows.entries()){
      const problem=message=>ctx.addIssue({code:"custom",message,path:[list,i]});
      if(ids.has(r.id))problem(`Duplicate ID ${r.id}`);ids.add(r.id);
      if(r.provinceId&&!indexes.provinces.has(r.provinceId))problem("Unknown province ID");
      if(r.districtId&&!indexes.districts.has(r.districtId))problem("Unknown district ID");
    }
    indexes[list]=ids;
  }
});

/** Load the checked-in source without manipulating IDs or names. @returns {Promise<object>} */
export async function readAddressBook(){
  try{return addressBookSchema.parse(JSON.parse(await readFile(new URL("./data/nepal-address-book.json",import.meta.url),"utf8")));}
  catch(error){throw new Error(`Invalid or missing prisma/data/nepal-address-book.json: ${error.message}`,{cause:error});}
}

/** Import new rows in batches and update only changed reference rows. @param {object} tx @param {object} data */
export async function importAddressBook(tx,data){
  for(const [key,model] of [["provinces","province"],["districts","district"],["municipalities","municipality"]]){
    const rows=data[key],repo=tx[model];
    const existing=new Map((await repo.findMany()).map(r=>[r.id,r]));
    for(let i=0;i<rows.length;i+=500)await repo.createMany({data:rows.slice(i,i+500),skipDuplicates:true});
    for(const {id,...fields} of rows){
      const previous=existing.get(id);
      if(previous&&Object.entries(fields).some(([k,v])=>previous[k]!==v))
        await repo.upsert({where:{id},create:{id,...fields},update:fields});
    }
    const stored=await repo.findMany({select:{id:true}});
    const storedIds=new Set(stored.map(row=>row.id));
    if(stored.length!==rows.length || rows.some(row=>!storedIds.has(row.id)))
      throw new Error(`${key}: stored IDs differ from source (${rows.length} rows); reconcile retired IDs before seeding.`);
  }
}
