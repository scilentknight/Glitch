import { assertMatch, exchange, requireConfig, GatewayError } from "./protocol.js";

/** @param {Object} config @param {Function} fetcher @returns {import('./protocol.js').PaymentProvider} */
export function khalti(config, fetcher = fetch) {
  requireConfig(config, ["KHALTI_SECRET_KEY","KHALTI_BASE_URL"]);
  const base = new URL(config.KHALTI_BASE_URL.replace(/\/?$/, "/"));
  const post = (url, body, allowed) => exchange(fetcher, new URL(url, base), {
    method:"POST", headers:{ "Content-Type":"application/json", Authorization:`Key ${config.KHALTI_SECRET_KEY}` },
    body:JSON.stringify(body),
  }, allowed);
  return {
    async initiate(attempt) {
      const {body} = await post("epayment/initiate/", {
        return_url:new URL("/api/v1/payments/callback/khalti",config.NEXT_PUBLIC_APP_URL).href,
        website_url:config.NEXT_PUBLIC_APP_URL, amount:attempt.amount,
        purchase_order_id:attempt.transactionUuid,purchase_order_name:`GLITCH ${attempt.order.number}`,
      });
      assertMatch(typeof body.pidx === "string" && body.pidx.length > 0 && body.pidx.length <= 191 &&
        typeof body.payment_url === "string" && URL.canParse(body.payment_url), "Invalid Khalti initiation response.");
      const destination = new URL(body.payment_url);
      assertMatch(["https://test-pay.khalti.com","https://pay.khalti.com"].includes(destination.origin) &&
        !destination.username && !destination.password, "Unrecognized Khalti checkout URL.");
      return {gatewayId:body.pidx,action:{type:"redirect",url:destination.href}};
    },
    async verify(attempt, callback) {
      assertMatch(attempt.gatewayId && (!callback || (callback.pidx === attempt.gatewayId && callback.purchase_order_id === attempt.transactionUuid)));
      const {body,status} = await post("epayment/lookup/", {pidx:attempt.gatewayId}, [400]);
      assertMatch(body.pidx === attempt.gatewayId && Number.isSafeInteger(body.total_amount) && body.total_amount === attempt.amount);
      if (status === 200 && ["Completed","Refunded"].includes(body.status)) {
        const refunded = body.status === "Refunded";
        assertMatch(body.refunded === refunded && typeof body.transaction_id === "string" &&
          body.transaction_id.length > 0 && body.transaction_id.length <= 191 && (!attempt.refId || attempt.refId === body.transaction_id));
        return {state:refunded ? "REFUNDED" : "PAID",refId:body.transaction_id,raw:body};
      }
      return {state:["Expired","User canceled","Canceled","Failed"].includes(body.status) ? "FAILED" : "PENDING",raw:body};
    },
    async refund(attempt, {mobile} = {}) {
      assertMatch(attempt.refId);
      const endpoint = new URL(`/api/merchant-transaction/${encodeURIComponent(attempt.refId)}/refund/`, base);
      const {body,status} = await post(endpoint, mobile ? {mobile} : {}, [400,422]);
      if (status === 400 || status === 422) throw new GatewayError(422, "Khalti rejected the refund. For bank payments supply the customer's Khalti mobile number.");
      if (body.detail !== "Transaction refund successful.") throw new GatewayError(502, "Refund outcome is uncertain; reconcile with Khalti.");
      return body;
    },
  };
}
