import { createHmac, timingSafeEqual } from "node:crypto";
import { assertMatch, exchange, merchantRefund, nprToPaisa, requireConfig } from "./protocol.js";

const requestNames = ["total_amount", "transaction_uuid", "product_code"];
const responseNames = ["transaction_code", "status", ...requestNames, "signed_field_names"];

/** @param {Object} fields @param {string[]} names @param {string} secret @returns {string} */
export function signEsewa(fields, names, secret) {
  const message = names.map((name) => `${name}=${fields[name]}`).join(",");
  return createHmac("sha256", secret).update(message).digest("base64");
}

/** @param {string} data Base64 callback envelope @returns {Object} */
export function decodeEsewa(data) {
  assertMatch(typeof data === "string" && data.length <= 8192 && /^[A-Za-z0-9+/]+=*$/.test(data), "Invalid eSewa callback.");
  let payload;
  try { payload = JSON.parse(Buffer.from(data, "base64").toString("utf8")); } catch { /* rejected below */ }
  assertMatch(payload && typeof payload === "object" && !Array.isArray(payload), "Invalid eSewa callback.");
  return payload;
}

/** @param {Object} config @param {Function} fetcher @returns {import('./protocol.js').PaymentProvider} */
export function esewa(config, fetcher = fetch) {
  requireConfig(config, ["ESEWA_SECRET_KEY","ESEWA_PRODUCT_CODE","ESEWA_PAYMENT_URL","ESEWA_STATUS_URL"]);
  return {
    async initiate(attempt) {
      const base = new URL("/api/v1/payments/callback/esewa", config.NEXT_PUBLIC_APP_URL);
      base.searchParams.set("attempt", attempt.transactionUuid);
      const fields = {
        amount: (attempt.amount / 100).toFixed(2), tax_amount: "0", product_service_charge: "0",
        product_delivery_charge: "0", total_amount: (attempt.amount / 100).toFixed(2),
        transaction_uuid: attempt.transactionUuid, product_code: config.ESEWA_PRODUCT_CODE,
        success_url: base.href, failure_url: `${base.href}&failed=1`, signed_field_names: requestNames.join(","),
      };
      fields.signature = signEsewa(fields, requestNames, config.ESEWA_SECRET_KEY);
      return { action: { type:"form", url:config.ESEWA_PAYMENT_URL, fields } };
    },
    async verify(attempt, callback) {
      let payload;
      if (callback && (callback.data !== undefined || !callback.failed)) {
        payload = decodeEsewa(callback.data);
        const names = String(payload.signed_field_names).split(",");
        assertMatch(names.length === responseNames.length &&
          responseNames.every((key) => names.includes(key) && Object.hasOwn(payload,key)));
        const expected = Buffer.from(signEsewa(payload, names, config.ESEWA_SECRET_KEY));
        const given = Buffer.from(String(payload.signature ?? ""));
        assertMatch(given.length === expected.length && timingSafeEqual(expected, given), "Invalid gateway signature.");
        assertMatch(payload.product_code === config.ESEWA_PRODUCT_CODE && payload.transaction_uuid === attempt.transactionUuid &&
          nprToPaisa(payload.total_amount) === attempt.amount && payload.status === "COMPLETE");
      }
      const url = new URL(config.ESEWA_STATUS_URL);
      url.search = new URLSearchParams({ product_code:config.ESEWA_PRODUCT_CODE, total_amount:(attempt.amount / 100).toFixed(2), transaction_uuid:attempt.transactionUuid }).toString();
      const {body} = await exchange(fetcher, url);
      const raw = payload ? {callback:payload,lookup:body} : {lookup:body};
      if (body.status) assertMatch(body.product_code === config.ESEWA_PRODUCT_CODE &&
        body.transaction_uuid === attempt.transactionUuid && nprToPaisa(body.total_amount) === attempt.amount);
      if (body.status === "COMPLETE" || body.status === "FULL_REFUND") {
        assertMatch(typeof body.ref_id === "string" && body.ref_id.length > 0 && body.ref_id.length <= 191 &&
          (!attempt.refId || attempt.refId === body.ref_id));
        if (payload) assertMatch(String(body.ref_id) === String(payload.transaction_code));
        return {state:body.status === "COMPLETE" ? "PAID" : "REFUNDED", refId:String(body.ref_id),raw};
      }
      // NOT_FOUND alone cannot revoke a previously issued form. Keep this
      // attempt addressable for any late capture after an explicit switch.
      return {state:["CANCELED","CANCELLED"].includes(body.status) ? "FAILED" : "PENDING",raw};
    },
    refund:merchantRefund,
  };
}
