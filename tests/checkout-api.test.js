import { beforeEach, expect, it, vi } from "vitest";
import { checkout, orderDetails } from "../src/lib/orders.js";
import { HttpError } from "../src/lib/api.js";

const {db,tx,current,resolve,inventory,start,ensure}=vi.hoisted(()=>({
  db:{order:{findUnique:vi.fn(),findUniqueOrThrow:vi.fn()},payment:{findFirst:vi.fn()}},
  tx:{order:{create:vi.fn(),findUnique:vi.fn()}},current:vi.fn(),resolve:vi.fn(),inventory:vi.fn(),start:vi.fn(),ensure:vi.fn(),
}));
vi.mock("@/lib/prisma",()=>({prisma:db}));
vi.mock("@/lib/env",()=>({env:{JWT_REFRESH_SECRET:"unit-test-server-key",NEXT_PUBLIC_APP_URL:"https://shop.example"}}));
vi.mock("@/lib/auth",()=>({currentUser:current,requireUser:vi.fn()}));
vi.mock("@/lib/rateLimit",()=>({clientIp:vi.fn(),rateLimit:vi.fn()}));
vi.mock("@/lib/address",()=>({resolveAddress:resolve}));
vi.mock("../src/lib/orders-inventory.js",()=>({lockedInventory:inventory}));
vi.mock("../src/lib/orders-payments.js",()=>({startPayment:start,ensureProvider:ensure,reconcile:vi.fn(),transaction:fn=>fn(tx)}));

const contact={fullName:"Ram Thapa",email:"RAM@example.test",number:"9800000000",countryCode:"+977"};
const address={provinceId:1,districtId:1,municipalityId:1,ward:3,street:"Market Road"};
const body={contact,address,checkoutKey:"edfb4422-902f-4514-b03a-6c8c2f71bab4",shippingMethod:"STANDARD",provider:"ESEWA",
  items:[{variantId:12,quantity:2,price:1}],total:1};
const request=(content=body)=>new Request("https://shop.example/api/v1/orders",{
  method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(content),
});
let order,view;
beforeEach(()=>{
  vi.resetAllMocks();order=null;view=null;
  current.mockResolvedValue(null);
  db.order.findUnique.mockImplementation(async({where})=>order&&(where.checkoutKey===order.checkoutKey||where.number===order.number)?order:null);
  db.order.findUniqueOrThrow.mockImplementation(async()=>view);
  tx.order.findUnique.mockResolvedValue(null);
  db.payment.findFirst.mockResolvedValue({provider:"ESEWA"});
  resolve.mockResolvedValue({data:address,snapshot:{...address,province:"Lookup province",district:"Lookup district",municipality:"Lookup municipality",fullName:"Ram Thapa",phone:"+9779800000000"}});
  inventory.mockResolvedValue(new Map([[12,{available:2,price:7000,color:"Black",size:"S",sku:"SNAPSHOT",
    product:{name:"Original name",status:"ACTIVE",deletedAt:null,category:{visible:true},drops:[]}}]]));
  tx.order.create.mockImplementation(async({data})=>{
    order={...data,id:1,status:"PENDING_PAYMENT",userId:data.userId ?? null};
    view={number:data.number,email:data.email,addressSnapshot:structuredClone(data.addressSnapshot),total:data.total,items:structuredClone(data.items.create)};
    return order;
  });
  start.mockImplementation(async o=>({number:o.number,status:o.status,action:{type:"complete"}}));
});

it("takes immutable server-priced snapshots and authorizes private details only by order cookie or actual owner",async()=>{
  const placed=await checkout(request()),receipt=await placed.json();
  expect(placed.status).toBe(201);
  const cookie=placed.headers.get("set-cookie");
  expect(cookie).toContain("HttpOnly");expect(cookie).toContain("Secure");
  expect(order).toMatchObject({email:"ram@example.test",subtotal:14000,total:29000,shipping:15000});
  expect(order.items.create[0]).toMatchObject({name:"Original name",price:7000,sku:"SNAPSHOT"});
  expect(order.addressSnapshot.province).toBe("Lookup province");
  const read=(headers={})=>orderDetails(new Request("https://shop.example/api/v1/orders/"+receipt.number,{headers}),receipt.number);
  await expect(read()).rejects.toMatchObject({status:404});
  await expect(read({cookie:`glitch_order_${receipt.number}=${body.checkoutKey}`})).rejects.toMatchObject({status:404});
  const owner=await read({cookie:cookie.split(";")[0]});
  expect(owner.headers.get("cache-control")).toContain("no-store");
  expect((await owner.json()).order.items[0].name).toBe("Original name");
  order.userId=7;
  current.mockResolvedValue({id:8});await expect(read({cookie:cookie.split(";")[0]})).rejects.toMatchObject({status:404});
  current.mockResolvedValue({id:7});await expect(read()).resolves.toBeInstanceOf(Response);
});
it("recovers a lost first response by exact replay without holding stock or creating another order",async()=>{
  const first=await checkout(request());
  const second=await checkout(request());
  expect(second.status).toBe(200);
  expect(second.headers.get("set-cookie").split(";")[0]).toBe(first.headers.get("set-cookie").split(";")[0]);
  expect(inventory).toHaveBeenCalledTimes(1);expect(tx.order.create).toHaveBeenCalledTimes(1);
  await expect(checkout(request({...body,contact:{...contact,email:"other@example.test"}}))).rejects.toMatchObject({status:404});
});
it("persists no order for a disabled gateway, but returns a recovery receipt if initialization fails after commit",async()=>{
  ensure.mockImplementationOnce(()=>{throw new HttpError(503,"Method unavailable");});
  await expect(checkout(request())).rejects.toMatchObject({status:503});expect(tx.order.create).not.toHaveBeenCalled();
  start.mockRejectedValueOnce(new HttpError(502,"Try again later"));
  const placed=await checkout(request());
  expect(placed.status).toBe(201);expect(placed.headers.get("set-cookie")).toContain("HttpOnly");
  expect((await placed.json()).action.url).toBe(`https://shop.example/order/${order.number}?payment=unavailable`);
});
