import bcrypt from "bcryptjs";
import { env } from "../src/lib/env.js";
import { prisma } from "../src/lib/prisma.js";
import { readAddressBook, importAddressBook } from "./addressBook.js";
import { optionKey } from "../src/lib/variants.js";

const collection=[
  ["Outerwear","outerwear","Signal Shell","signal-shell","shell","Seam-sealed ripstop shell with an asymmetric storm flap and a stowaway hood.",649000],
  ["Tees","tees","Frequency Tee","frequency-tee","tee","A boxy heavyweight cotton tee. Dropped shoulder, rib collar and a cropped street fit.",249000],
  ["Bottoms","bottoms","Vector Cargo","vector-cargo","cargo","Articulated cargo trousers with adjustable hems and oversized field pockets.",499000],
  ["Layers","layers","Static Hoodie","static-hoodie","hoodie","Brushed loopback fleece cut wide with a structured hood and hidden hand pockets.",449000]
];

/** Bootstrap merchant-editable content only once; never reset prices, stock or passwords on reseed. */
async function seed(){
  const data=await readAddressBook();
  const email="scilentknight512@gmail.com";
  const admin=await prisma.user.findUnique({where:{email},select:{id:true,role:true}});
  if(admin&&admin.role!=="ADMIN")throw new Error("Seed admin email belongs to a non-admin account.");
  if(!admin&&!env.SEED_ADMIN_PASSWORD)throw new Error("Set SEED_ADMIN_PASSWORD to bootstrap the first admin.");
  if(!admin)await prisma.user.upsert({where:{email},update:{},create:{firstName:"Scilent",lastName:"Knight",email,countryCode:"+977",number:"9861252006",phone:"+9779861252006",isVerified:true,role:"ADMIN",passwordHash:await bcrypt.hash(env.SEED_ADMIN_PASSWORD,12)}});
  await prisma.$transaction(tx=>importAddressBook(tx,data),{timeout:120000});
  console.log("Address book verified:",Object.fromEntries(Object.entries(data).map(([k,v])=>[k,v.length])));
  await prisma.$transaction(async tx=>{
    // Starter attribute catalog; the admin can rename or extend it under Attributes.
    const catalog={};
    for(const [position,[name,values]] of [["Color",["Carbon","Moss"]],["Size",["S","M","L","XL"]]].entries()){
      const attribute=await tx.attribute.upsert({where:{name},update:{},create:{name,position}});
      catalog[name]={id:attribute.id,values:{}};
      for(const [i,value] of values.entries()){
        const v=await tx.attributeValue.upsert({where:{attributeId_value:{attributeId:attribute.id,value}},update:{},create:{attributeId:attribute.id,value,position:i}});
        catalog[name].values[value]=v.id;
      }
    }
    const option=(name,value)=>({attributeId:catalog[name].id,valueId:catalog[name].values[value]});
    for(const [position,[category,categorySlug,name,slug,asset,description,price]] of collection.entries()){
      const {id:categoryId}=await tx.category.upsert({where:{slug:categorySlug},create:{name:category,slug:categorySlug,position},update:{}});
      await tx.category.updateMany({where:{id:categoryId,code:null},data:{code:`CAT-${String(categoryId).padStart(5,"0")}`}});
      if(!await tx.product.findUnique({where:{slug},select:{id:true}})){
        const product=await tx.product.create({data:{name,slug,description,categoryId,status:"ACTIVE",
          images:{create:[{url:`/editorial/${asset}.webp`,alt:`${name}, front view`}]}}});
        await tx.product.update({where:{id:product.id},data:{code:`GLT-${String(product.id).padStart(5,"0")}`}});
        for(const [c,color] of ["Carbon","Moss"].entries())for(const [i,size] of ["S","M","L","XL"].entries()){
          const options=[option("Color",color),option("Size",size)];
          await tx.variant.create({data:{productId:product.id,price,stock:8-i-c,sku:`GL-${asset.toUpperCase()}-${c}-${size}`,
            title:`${color} / ${size}`,optionKey:optionKey(options),options:{create:options}}});
        }
      }
      await tx.productImage.updateMany({where:{product:{slug},url:`/editorial/${asset}.svg`},data:{url:`/editorial/${asset}.webp`}});
    }
    for(const [position,key] of ["collections","catalog","drops"].entries())await tx.homeSection.upsert({where:{key},update:{},create:{key,title:{collections:"Field collections",catalog:"New arrivals",drops:"Drop calendar"}[key],position}});
    if(!await tx.banner.count())await tx.banner.create({data:{title:"DEFY THE CODE",subtitle:"You are the anomaly. Move different. The system wasn't built for you.",href:"/#catalog"}});
  });
}
try{await seed();}finally{await prisma.$disconnect();}
