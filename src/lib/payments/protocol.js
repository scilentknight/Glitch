/**
 * @typedef {{transactionUuid:string,amount:number,gatewayId?:string,refId?:string,order:{number:string}}} Attempt
 * @typedef {{type:'form',url:string,fields:Object}|{type:'redirect',url:string}|{type:'complete'}} PaymentAction
 * @typedef {{state:'DUE'|'PAID'|'PENDING'|'FAILED'|'REFUNDED',raw:Object,refId?:string}} Verification
 * @typedef {Object} PaymentProvider
 * @property {(attempt:Attempt)=>Promise<{action:PaymentAction,gatewayId?:string}>} initiate
 * @property {(attempt:Attempt, callback?:Object)=>Promise<Verification>} verify When callback is absent use an authenticated server-side lookup.
 * @property {(attempt:Attempt,options?:Object)=>Promise<Object>} refund Full refund only. Throws with 405 if merchant-assisted.
 */
export class GatewayError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** @param {Object} config @param {string[]} keys @returns {void} */
export function requireConfig(config, keys) {
  if (keys.some((key) => !String(config[key] ?? "").trim()))
    throw new GatewayError(503, "This payment method is not configured. Choose another method.");
}

/** @param {string} value @param {string} message @returns {void} */
export function assertMatch(value, message = "Gateway response does not match this payment attempt.") {
  if (!value) throw new GatewayError(400, message);
}

/** Exact decimal parsing; never compare currency with a floating point tolerance. */
export function nprToPaisa(value) {
  const text = String(value ?? "");
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(text)) return null;
  const [whole, fraction = ""] = text.replaceAll(",", "").split(".");
  const paisa = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(paisa) ? paisa : null;
}

/** Use bounded requests; authorization headers must never follow an external redirect. */
export async function exchange(fetcher, url, init = {}, allowed = []) {
  try {
    const res = await fetcher(url, {
      ...init,
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok && !allowed.includes(res.status)) throw new Error("Gateway HTTP error");
    const body = await res.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("Unknown response");
    return { status: res.status, body };
  } catch {
    throw new GatewayError(502, "The gateway could not confirm the transaction. Check its status before paying again.");
  }
}

export async function merchantRefund() {
  throw new GatewayError(405, "This gateway requires a merchant-assisted refund.");
}
