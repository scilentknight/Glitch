import { createHmac, generateKeyPairSync, verify as verifyRsa } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { esewa } from "../src/lib/payments/esewa.js";
import { khalti } from "../src/lib/payments/khalti.js";
import { connectips } from "../src/lib/payments/connectips.js";
import { cod } from "../src/lib/payments/cod.js";

const config={NEXT_PUBLIC_APP_URL:"https://shop.example",ESEWA_PRODUCT_CODE:"TEST",ESEWA_SECRET_KEY:"test-only-secret",
  ESEWA_PAYMENT_URL:"https://example.test/form",ESEWA_STATUS_URL:"https://example.test/status/",
  KHALTI_SECRET_KEY:"unit-test",KHALTI_BASE_URL:"https://example.test/api/v2"};
const attempt={transactionUuid:"abcdef1234567890abcd",amount:123456,order:{number:"GL-0000000000000001"}};
const mock=(data,status=200)=>vi.fn(async()=>Response.json(data,{status}));
const lookup={product_code:"TEST",transaction_uuid:attempt.transactionUuid,total_amount:1234.56,status:"COMPLETE",ref_id:"ref123"};
const signedNames="transaction_code,status,total_amount,transaction_uuid,product_code,signed_field_names";
function envelope(edits={},after={}) {
  const payload={transaction_code:"ref123",status:"COMPLETE",total_amount:"1,234.56",transaction_uuid:attempt.transactionUuid,
    product_code:"TEST",signed_field_names:signedNames,...edits};
  const plain=payload.signed_field_names.split(",").map(key=>`${key}=${payload[key]}`).join(",");
  payload.signature=createHmac("sha256",config.ESEWA_SECRET_KEY).update(plain).digest("base64");
  return Buffer.from(JSON.stringify({...payload,...after})).toString("base64");
}

describe("eSewa ePay v2",()=>{
  it("signs the form exactly and uses a separate, server-priced status lookup",async()=>{
    const fetcher=mock(lookup), gateway=esewa(config,fetcher);
    const {action}=await gateway.initiate(attempt);
    expect(action.fields).toMatchObject({total_amount:"1234.56",product_code:"TEST",signed_field_names:"total_amount,transaction_uuid,product_code",
      signature:"5oR8rKXBF72RGOwU5+KDskrMX6tCK9dNiyB6E2pWRws="});
    expect(await gateway.verify(attempt,{data:envelope()})).toMatchObject({state:"PAID",refId:"ref123"});
    const [url,init]=fetcher.mock.calls[0];
    expect(url.origin+url.pathname).toBe(config.ESEWA_STATUS_URL);
    expect(Object.fromEntries(url.searchParams)).toEqual({product_code:"TEST",transaction_uuid:attempt.transactionUuid,total_amount:"1234.56"});
    expect(init.redirect).toBe("error");
  });
  it("uses the declared response signing order while requiring the whole field set",async()=>{
    const data=envelope({signed_field_names:signedNames.split(",").reverse().join(",")});
    expect((await esewa(config,mock(lookup)).verify(attempt,{data})).state).toBe("PAID");
  });
  it.each([
    ["tampered status",envelope({},{status:"CANCELED"})],["bad signature",envelope({},{signature:"wrong"})],
    ["unsigned amount",envelope({signed_field_names:"transaction_uuid,product_code"})],
    ["wrong signed amount",envelope({total_amount:"1234.55"})],["wrong attempt",envelope({transaction_uuid:"other"})],
    ["wrong merchant",envelope({product_code:"other"})],["malformed envelope","not base64"],
  ])("rejects %s before any lookup",async(_,data)=>{
    const fetcher=mock(lookup);
    await expect(esewa(config,fetcher).verify(attempt,{failed:"1",data})).rejects.toMatchObject({status:400});
    expect(fetcher).not.toHaveBeenCalled();
  });
  it.each([["wrong amount",{total_amount:"1234.569"}],["changed transaction code",{ref_id:"another"}],
    ["different merchant",{product_code:"elsewhere"}],["cross-attempt failure",{status:"CANCELED",transaction_uuid:"wrong"}]])(
    "rejects an official response with %s",async(_,edits)=>{
      await expect(esewa(config,mock({...lookup,...edits})).verify(attempt,{data:envelope()})).rejects.toMatchObject({status:400});
    });
  it.each([["PENDING","PENDING"],["AMBIGUOUS","PENDING"],["NOT_FOUND","PENDING"],["CANCELED","FAILED"],
    ["PARTIAL_REFUND","PENDING"],["FULL_REFUND","REFUNDED"],["COMPLETE","PAID"]])("reconciles %s, ignoring the browser failure flag",async(status,state)=>{
    expect((await esewa(config,mock({...lookup,status})).verify(attempt,{failed:"1"})).state).toBe(state);
  });
});

describe("Khalti ePayment",()=>{
  const payment={...attempt,gatewayId:"pidx-123"};
  const result={pidx:"pidx-123",total_amount:123456,status:"Completed",transaction_id:"kref",refunded:false};
  it("initializes with stored paisa and the unique attempt; rejects foreign checkout destinations",async()=>{
    const f=mock({pidx:"pidx-123",payment_url:"https://test-pay.khalti.com/?pidx=pidx-123"});
    expect(await khalti(config,f).initiate(attempt)).toMatchObject({gatewayId:"pidx-123",action:{type:"redirect"}});
    expect(JSON.parse(f.mock.calls[0][1].body)).toMatchObject({amount:123456,purchase_order_id:attempt.transactionUuid});
    expect(f.mock.calls[0][1].headers.Authorization).toBe("Key unit-test");
    await expect(khalti(config,mock({pidx:"pidx-123",payment_url:"https://other.example/"})).initiate(attempt)).rejects.toThrow();
  });
  it.each([["Completed",200,"PAID"],["User canceled",400,"FAILED"],["Expired",400,"FAILED"],["Initiated",200,"PENDING"],
    ["Pending",200,"PENDING"],["Partially Refunded",200,"PENDING"],["Refunded",200,"REFUNDED"]])(
    "maps lookup %s without trusting the callback status",async(status,http,state)=>{
      const f=mock({...result,status,refunded:status==="Refunded"},http);
      expect((await khalti(config,f).verify(payment,{pidx:payment.gatewayId,purchase_order_id:payment.transactionUuid,status:"Completed"})).state).toBe(state);
      expect(JSON.parse(f.mock.calls[0][1].body)).toEqual({pidx:payment.gatewayId});
    });
  it.each([{total_amount:123455},{pidx:"other"},{status:"Refunded"},{transaction_id:null}])("rejects inconsistent lookup %#",async(edits)=>{
    await expect(khalti(config,mock({...result,...edits})).verify(payment)).rejects.toMatchObject({status:400});
  });
  it("uses the captured transaction for a full bank refund; an unknown outcome is not success",async()=>{
    const f=mock({detail:"Transaction refund successful."});
    await khalti(config,f).refund({...payment,refId:"kref"},{mobile:"9800000000"});
    expect(f.mock.calls[0][0].pathname).toBe("/api/merchant-transaction/kref/refund/");
    expect(JSON.parse(f.mock.calls[0][1].body)).toEqual({mobile:"9800000000"});
    await expect(khalti(config,mock({detail:"queued"})).refund({...payment,refId:"kref"})).rejects.toMatchObject({status:502});
  });
});

describe("ConnectIPS",()=>{
  const {publicKey,privateKey}=generateKeyPairSync("rsa",{modulusLength:2048});
  const merchant={CONNECTIPS_PRIVATE_KEY:privateKey.export({format:"pem",type:"pkcs8"}).toString(),CONNECTIPS_MERCHANT_ID:"550",
    CONNECTIPS_APP_ID:"MER-550-APP-1",CONNECTIPS_APP_NAME:"GLITCH",CONNECTIPS_PASSWORD:"test",
    CONNECTIPS_PAYMENT_URL:"https://example.test/pay",CONNECTIPS_VERIFY_URL:"https://example.test/validate"};
  const response={status:"SUCCESS",merchantId:550,appId:merchant.CONNECTIPS_APP_ID,referenceId:attempt.transactionUuid,txnAmt:"123456"};
  it("independently validates both ordered RSA signatures and the bank's echoed reference",async()=>{
    const f=mock(response),gateway=connectips(merchant,f);
    const {action:{fields}}=await gateway.initiate(attempt);
    const text=`MERCHANTID=550,APPID=MER-550-APP-1,APPNAME=GLITCH,TXNID=${attempt.transactionUuid},TXNDATE=${fields.TXNDATE},TXNCRNCY=NPR,TXNAMT=123456,REFERENCEID=${attempt.order.number},REMARKS=GLITCH order,PARTICULARS=${attempt.order.number},TOKEN=TOKEN`;
    expect(fields.TXNDATE).toMatch(/^\d{2}-\d{2}-\d{4}$/);
    expect(verifyRsa("RSA-SHA256",Buffer.from(text),publicKey,Buffer.from(fields.TOKEN,"base64"))).toBe(true);
    expect(await gateway.verify(attempt,{TXNID:attempt.transactionUuid})).toMatchObject({state:"PAID"});
    const {token,...body}=JSON.parse(f.mock.calls[0][1].body);
    expect(body).toEqual({merchantId:550,appId:merchant.CONNECTIPS_APP_ID,referenceId:attempt.transactionUuid,txnAmt:123456});
    expect(verifyRsa("RSA-SHA256",Buffer.from(`MERCHANTID=550,APPID=MER-550-APP-1,REFERENCEID=${attempt.transactionUuid},TXNAMT=123456`),publicKey,Buffer.from(token,"base64"))).toBe(true);
  });
  it.each([{merchantId:551},{appId:"other"},{txnAmt:1234.56},{referenceId:"other"}])("rejects mismatched bank metadata %#",async(change)=>{
    await expect(connectips(merchant,mock({...response,...change})).verify(attempt)).rejects.toMatchObject({status:400});
  });
  it("holds an incomplete/error response, distinguishes actual debit failure",async()=>{
    expect((await connectips(merchant,mock({status:"ERROR"})).verify(attempt)).state).toBe("PENDING");
    expect((await connectips(merchant,mock({...response,status:"FAILED"})).verify(attempt)).state).toBe("FAILED");
  });
});

describe("provider availability",()=>{
  it.each([esewa,khalti,connectips])("%s rejects missing merchant configuration",factory=>{
    expect(()=>factory({},vi.fn())).toThrow(expect.objectContaining({status:503}));
  });
  it("COD confirms a debt, not a received payment or automated refund",async()=>{
    expect(await cod().verify({...attempt,provider:"COD"})).toMatchObject({state:"DUE"});
    await expect(cod().refund()).rejects.toMatchObject({status:405});
  });
});
