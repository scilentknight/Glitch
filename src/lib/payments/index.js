import { env } from "../env.js";
import { esewa } from "./esewa.js";
import { khalti } from "./khalti.js";
import { connectips } from "./connectips.js";
import { cod } from "./cod.js";
import { GatewayError } from "./protocol.js";

/** @param {'ESEWA'|'KHALTI'|'CONNECTIPS'|'COD'} name @returns {import('./protocol.js').PaymentProvider} */
export function provider(name) {
  const methods = {ESEWA:esewa,KHALTI:khalti,CONNECTIPS:connectips,COD:cod};
  if (!Object.hasOwn(methods,name)) throw new GatewayError(400,"Unknown payment method.");
  return methods[name](env);
}
