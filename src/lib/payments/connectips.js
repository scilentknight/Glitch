import { createPrivateKey, sign } from "node:crypto";
import { assertMatch, exchange, merchantRefund, requireConfig, GatewayError } from "./protocol.js";

/** @param {Object} config @param {Function} fetcher @returns {import('./protocol.js').PaymentProvider} */
export function connectips(config, fetcher = fetch) {
  requireConfig(config, ["CONNECTIPS_PRIVATE_KEY","CONNECTIPS_MERCHANT_ID","CONNECTIPS_APP_ID","CONNECTIPS_APP_NAME","CONNECTIPS_PASSWORD","CONNECTIPS_PAYMENT_URL","CONNECTIPS_VERIFY_URL"]);
  const merchant = String(config.CONNECTIPS_MERCHANT_ID);
  const app = config.CONNECTIPS_APP_ID;
  if (!/^[1-9]\d*$/.test(merchant) || !Number.isSafeInteger(Number(merchant)))
    throw new GatewayError(503,"ConnectIPS merchant ID is not configured correctly.");
  let key;
  try {
    key = createPrivateKey(config.CONNECTIPS_PRIVATE_KEY.replaceAll("\\n","\n"));
    if (key.asymmetricKeyType !== "rsa") throw new Error();
  } catch { throw new GatewayError(503,"ConnectIPS merchant RSA private key is not available."); }
  const token = (fields) => {
    try {
      return sign("RSA-SHA256", Buffer.from(Object.entries(fields).map(([k,v])=>`${k}=${v}`).join(",")),key).toString("base64");
    } catch { throw new GatewayError(503,"ConnectIPS merchant certificate is not available."); }
  };
  return {
    async initiate(attempt) {
      const date = new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Kathmandu",day:"2-digit",month:"2-digit",year:"numeric"}).format(new Date()).replaceAll("/","-");
      const fields = {MERCHANTID:merchant,APPID:app,APPNAME:config.CONNECTIPS_APP_NAME,TXNID:attempt.transactionUuid,
        TXNDATE:date,TXNCRNCY:"NPR",TXNAMT:String(attempt.amount),REFERENCEID:attempt.order.number,REMARKS:"GLITCH order",PARTICULARS:attempt.order.number};
      fields.TOKEN = token({...fields,TOKEN:"TOKEN"});
      return {action:{type:"form",url:config.CONNECTIPS_PAYMENT_URL,fields}};
    },
    async verify(attempt, callback) {
      assertMatch(!callback || callback.TXNID === attempt.transactionUuid);
      const signed = token({MERCHANTID:merchant,APPID:app,REFERENCEID:attempt.transactionUuid,TXNAMT:attempt.amount});
      const {body} = await exchange(fetcher,config.CONNECTIPS_VERIFY_URL,{
        method:"POST",headers:{Authorization:`Basic ${Buffer.from(`${app}:${config.CONNECTIPS_PASSWORD}`).toString("base64")}`,"Content-Type":"application/json"},
        body:JSON.stringify({merchantId:Number(merchant),appId:app,referenceId:attempt.transactionUuid,txnAmt:attempt.amount,token:signed}),
      });
      if (["SUCCESS","FAILED"].includes(body.status)) {
        assertMatch(String(body.merchantId) === merchant && body.appId === app && body.referenceId === attempt.transactionUuid &&
          /^\d+(?:\.0+)?$/.test(String(body.txnAmt)) && Number(body.txnAmt) === attempt.amount);
        return body.status==="SUCCESS" ? {state:"PAID",raw:body,refId:body.referenceId} : {state:"FAILED",raw:body};
      }
      return {state:"PENDING",raw:body};
    },
    refund:merchantRefund,
  };
}
