import { beforeEach, describe, expect, it, vi } from "vitest";
import { startPayment, reconcile, refundPayment } from "../src/lib/orders-payments.js";
import { checkoutCapability, guestDigest, matchesGuest } from "../src/lib/orders-guest.js";

const {db,lookup,begin,reverse}=vi.hoisted(()=>({db:{},lookup:vi.fn(),begin:vi.fn(),reverse:vi.fn()}));
vi.mock("../src/lib/prisma.js",()=>({prisma:db}));
vi.mock("../src/lib/env.js",()=>({env:{MAIL_FROM_ADDRESS:"store@example.test",NEXT_PUBLIC_APP_URL:"https://shop.example"}}));
vi.mock("@prisma/client",()=>({Prisma:{join:ids=>ids}}));
vi.mock("../src/lib/payments/index.js",async()=>{
  const {cod}=await import("../src/lib/payments/cod.js");
  return {provider:name=>name==="COD"?cod():{verify:lookup,initiate:begin,refund:reverse}};
});

// Transactional in-memory fixture: serial row-lock acquisition, rollback and
// copies for reads. Run the production claim/settle code, not a model of it.
let state,tail,lockCalls;
const copy=structuredClone;
const line={variantId:11,quantity:2,sku:"BLUE-S",name:"Original product",price:10000};
const defaultOrder={id:1,number:"GL-0000000000000001",status:"PENDING_PAYMENT",total:35000,email:"buyer@example.test",items:[line]};
const orderById=id=>state.orders.find(o=>o.id===id);
function matches(p,w) {
  return (!w.orderId || p.orderId===w.orderId) && (!w.order || orderById(p.orderId).number===w.order.number) &&
    (!w.transactionUuid || p.transactionUuid===w.transactionUuid) &&
    (w.id==null || (typeof w.id==="object"?p.id!==w.id.not:p.id===w.id)) &&
    (!w.status || (typeof w.status==="object"?w.status.in.includes(p.status):p.status===w.status));
}
function getAttempt(p,include) {return p?copy(include?{...p,order:orderById(p.orderId)}:p):null;}
function makeAttempt(data={}) {
  const p={id:state.payments.length+1,orderId:1,amount:35000,provider:"ESEWA",status:"PENDING",
    raw:{action:{type:"form",url:"https://example.test/checkout"}},refId:null,updatedAt:new Date(0),...data};
  p.transactionUuid??=p.id.toString(16).padStart(20,"0");
  state.payments.push(p);
  return getAttempt(p,true);
}
beforeEach(()=>{
  vi.resetAllMocks();
  state={orders:[copy(defaultOrder)],payments:[],movements:[],mail:[],events:[],stock:4,holds:0};
  tail=Promise.resolve();lockCalls=[];
  Object.assign(db,{
    $transaction:vi.fn((fn,options)=>{
      expect(options.isolationLevel).toBe("ReadCommitted");
      const current=tail.then(async()=>{
        const save=copy(state);
        try{return await fn(db);}
        catch(e){
          // Preserve rows another concurrent caller advanced after our snapshot
          // (gateway initiate + updateMany run outside the DB transaction).
          const rolled=copy(save);
          for(const row of state.payments){
            const prior=rolled.payments.find(p=>p.id===row.id);
            if(!prior)rolled.payments.push(copy(row));
            else if(prior.status!==row.status || JSON.stringify(prior.raw)!==JSON.stringify(row.raw))
              Object.assign(prior,copy(row));
          }
          state={...save,payments:rolled.payments,orders:state.orders,movements:state.movements,mail:state.mail,events:state.events,stock:state.stock,holds:state.holds};
          throw e;
        }
      });
      tail=current.catch(()=>{});
      return current;
    }),
    $queryRaw:vi.fn(async(template,...params)=>{lockCalls.push([template.join("?"),params]);return [];}),
    order:{
      findUniqueOrThrow:async({where})=>copy(orderById(where.id)),
      update:async({where,data})=>{
        const {events,...values}=data;
        Object.assign(orderById(where.id),values);
        if(events)state.events.push(events.create);
      },
    },
    payment:{
      findFirst:async({where,include})=>getAttempt([...state.payments].reverse().find(p=>matches(p,where)),include),
      findUniqueOrThrow:async({where})=>getAttempt(state.payments.find(p=>p.id===where.id)),
      count:async({where})=>state.payments.filter(p=>matches(p,where)).length,
      create:async({data})=>makeAttempt(data),
      update:async({where,data})=>Object.assign(state.payments.find(p=>p.id===where.id),copy(data)),
      updateMany:async({where,data})=>{
        const rows=state.payments.filter(p=>matches(p,where));rows.forEach(p=>Object.assign(p,copy(data)));
        return {count:rows.length};
      },
    },
    variant:{
      findMany:async()=>[{id:11,stock:state.stock,lowStockThreshold:2}],
      updateMany:async({where,data})=>{
        if(state.stock<where.stock.gte)return {count:0};
        state.stock-=data.stock.decrement;return {count:1};
      },
      update:async({data})=>{state.stock+=data.stock.increment;},
    },
    orderItem:{groupBy:async()=>state.holds?[{variantId:11,_sum:{quantity:state.holds}}]:[]},
    stockMovement:{create:async({data})=>state.movements.push(data)},
    orderEvent:{create:async({data})=>state.events.push(data)},
    user:{findMany:async()=>[{id:2,email:"admin@example.test"}]},
    mailJob:{upsert:async({where,create})=>{if(!state.mail.some(m=>m.key===where.key))state.mail.push(create);}},
  });
  lookup.mockImplementation(async att=>({state:"PAID",raw:{status:"COMPLETE"},refId:`ref${att.id}`}));
  begin.mockResolvedValue({gatewayId:"pidx",action:{type:"redirect",url:"https://example.test/checkout"}});
});

describe("order settlement and replay",()=>{
  it("concurrent callbacks debit inventory, alert staff and confirm the customer once",async()=>{
    const attempt=makeAttempt();
    await Promise.all([reconcile(attempt),reconcile(attempt)]);
    expect(state.orders[0].status).toBe("CONFIRMED");
    expect(state.payments[0].status).toBe("PAID");
    expect(state.stock).toBe(2);expect(state.movements).toHaveLength(1);
    expect(state.mail.map(m=>m.email).sort()).toEqual(["admin@example.test","buyer@example.test"]);
    expect(state.mail.find(m=>m.key.startsWith("confirmed")).text).toContain("Original product");
    expect(lockCalls.some(([sql])=>sql.includes("ORDER BY id FOR UPDATE"))).toBe(true);
  });
  it("insufficient free stock after expiry retains a capture for review, never oversells or initiates again",async()=>{
    state.holds=3;
    const a=makeAttempt();
    await reconcile(a);
    await reconcile(a);
    expect(state.stock).toBe(4);expect(state.movements).toHaveLength(0);
    expect(state.payments[0].status).toBe("PAID_REVIEW");
    expect(state.events).toHaveLength(1);
    await expect(startPayment(defaultOrder,"COD",true)).rejects.toMatchObject({status:409});
  });
  it("two orders competing for the last units cannot both fulfill",async()=>{
    state.stock=2;state.orders.push({...copy(defaultOrder),id:2,number:"GL-0000000000000002"});
    await Promise.all([reconcile(makeAttempt()),reconcile(makeAttempt({orderId:2}))]);
    expect(state.stock).toBe(0);
    expect(state.payments.map(p=>p.status).sort()).toEqual(["PAID","PAID_REVIEW"]);
  });
  it("checks official status before switching and leaves an uncertain attempt intact",async()=>{
    const a=makeAttempt();
    lookup.mockResolvedValue({state:"PENDING",raw:{lookup:{status:"AMBIGUOUS"}}});
    await expect(startPayment(defaultOrder,"COD",true)).rejects.toMatchObject({status:409});
    expect(state.payments).toHaveLength(1);expect(state.stock).toBe(4);
    expect(lookup).toHaveBeenCalledWith(expect.objectContaining({id:a.id}),undefined);
  });
  it("a verified failure can switch to COD; late electronic capture is excess, not a second sale",async()=>{
    const original=makeAttempt();
    lookup.mockResolvedValueOnce({state:"FAILED",raw:{lookup:{status:"CANCELED"}}});
    expect(await startPayment(defaultOrder,"COD",true)).toMatchObject({status:"CONFIRMED",action:{type:"complete"}});
    expect(state.payments[1].status).toBe("DUE");
    await reconcile(original);
    expect(state.payments.map(p=>p.status)).toEqual(["EXCESS","DUE"]);
    expect(state.movements).toHaveLength(1);
    expect(state.mail.filter(m=>m.key.startsWith("excess:"))).toHaveLength(1);
  });
  it("replaying a failed checkout does not open a new attempt; simultaneous explicit retries claim just one",async()=>{
    makeAttempt({status:"FAILED"});
    await startPayment(defaultOrder,"KHALTI");
    expect(begin).not.toHaveBeenCalled();
    const results=await Promise.allSettled([startPayment(defaultOrder,"KHALTI",true),startPayment(defaultOrder,"KHALTI",true)]);
    expect(results.filter(x=>x.status==="fulfilled")).toHaveLength(1);
    expect(begin).toHaveBeenCalledTimes(1);expect(state.payments).toHaveLength(2);
    const resumed=await startPayment(defaultOrder,"KHALTI");
    expect(resumed.action.url).toBe("https://example.test/checkout");
    expect(begin).toHaveBeenCalledTimes(1);
  });
  it("a stale pending lookup cannot undo a verified cancellation",async()=>{
    const attempt=makeAttempt();
    lookup.mockResolvedValueOnce({state:"FAILED",raw:{lookup:{status:"CANCELED"}}})
      .mockResolvedValueOnce({state:"PENDING",raw:{lookup:{status:"PENDING"}}});
    await reconcile(attempt);await reconcile(attempt);
    expect(state.payments[0].status).toBe("FAILED");
  });
  it("does not issue a cached redirect if an older attempt was captured for review",async()=>{
    makeAttempt({status:"PAID_REVIEW"});makeAttempt({provider:"KHALTI"});
    await expect(startPayment(defaultOrder,"KHALTI")).rejects.toMatchObject({status:409});
    expect(begin).not.toHaveBeenCalled();
  });
  it("checks available inventory before sending a fresh retry to an online gateway",async()=>{
    makeAttempt({status:"FAILED"});state.holds=4;
    await expect(startPayment(defaultOrder,"KHALTI",true)).rejects.toMatchObject({status:409});
    expect(begin).not.toHaveBeenCalled();expect(state.payments).toHaveLength(1);
  });
  it("a mismatch between the captured attempt and immutable order total rolls back",async()=>{
    await expect(reconcile(makeAttempt({amount:1}))).rejects.toMatchObject({status:409});
    expect(state.movements).toHaveLength(0);expect(state.payments[0].status).toBe("PENDING");
  });
});

describe("full refunds",()=>{
  it("never refunds unpaid COD; verifies a merchant-assisted eSewa reversal",async()=>{
    const cash=makeAttempt({provider:"COD",status:"DUE"});
    await expect(refundPayment(cash.order.number,cash.transactionUuid)).rejects.toMatchObject({status:409});
    const a=makeAttempt();
    await reconcile(a);
    lookup.mockResolvedValue({state:"REFUNDED",refId:`ref${a.id}`,raw:{status:"FULL_REFUND"}});
    expect(await refundPayment(a.order.number,a.transactionUuid)).toMatchObject({status:"REFUNDED"});
    expect(reverse).not.toHaveBeenCalled();
  });
  it("records the original sale refund and restores unshipped stock exactly once",async()=>{
    const a=makeAttempt({provider:"KHALTI"});
    await reconcile(a);reverse.mockResolvedValue({detail:"Transaction refund successful."});
    await refundPayment(a.order.number,a.transactionUuid);
    await refundPayment(a.order.number,a.transactionUuid);
    expect(reverse).toHaveBeenCalledTimes(1);expect(state.stock).toBe(4);
    expect(state.movements.map(m=>m.delta)).toEqual([-2,2]);expect(state.orders[0].status).toBe("REFUNDED");
  });
  it("refund of an excess charge leaves the original fulfillment and stock untouched",async()=>{
    const a=makeAttempt(),b=makeAttempt({provider:"KHALTI"});
    await reconcile(a);await reconcile(b);
    reverse.mockResolvedValue({});
    await refundPayment(b.order.number,b.transactionUuid);
    expect(state.payments.map(p=>p.status)).toEqual(["PAID","REFUNDED"]);
    expect(state.stock).toBe(2);expect(state.orders[0].status).toBe("CONFIRMED");
  });
  it("an indeterminate refund is looked up, never issued twice",async()=>{
    const a=makeAttempt({provider:"KHALTI"});
    await reconcile(a);reverse.mockRejectedValue(Object.assign(new Error("timeout"),{status:502}));
    await expect(refundPayment(a.order.number,a.transactionUuid)).rejects.toMatchObject({status:502});
    await expect(refundPayment(a.order.number,a.transactionUuid)).rejects.toMatchObject({status:409});
    expect(reverse).toHaveBeenCalledTimes(1);expect(state.payments[0].status).toBe("REFUNDING");
    lookup.mockResolvedValue({state:"REFUNDED",refId:"ref1",raw:{status:"Refunded"}});
    await refundPayment(a.order.number,a.transactionUuid);
    expect(state.stock).toBe(4);
  });
});

it("guest capability requires the matching order and original checkout; supports existing opaque cookie hashes",()=>{
  const body={checkoutKey:"key",contact:{email:"buyer@example.test",number:"9800000000"},address:{ward:7},
    items:[{variantId:11,quantity:2}],shippingMethod:"STANDARD",provider:"COD"};
  const token=checkoutCapability("server-test-secret","GL-1",body),hash=guestDigest(token);
  expect(matchesGuest(hash,checkoutCapability("server-test-secret","GL-1",copy(body)))).toBe(true);
  expect(matchesGuest(hash,checkoutCapability("server-test-secret","GL-2",body))).toBe(false);
  expect(matchesGuest(hash,checkoutCapability("server-test-secret","GL-1",{...body,address:{ward:6}}))).toBe(false);
  expect(matchesGuest(hash,body.checkoutKey)).toBe(false);expect(matchesGuest("corrupt",token)).toBe(false);
  const old="aa".repeat(32);expect(matchesGuest(guestDigest(old),old)).toBe(true);
});
