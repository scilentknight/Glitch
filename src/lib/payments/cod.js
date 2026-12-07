import { assertMatch, merchantRefund } from "./protocol.js";

/** COD confirmation accepts a delivery commitment, never represents money received.
 * @returns {import('./protocol.js').PaymentProvider}
 */
export function cod() {
  return {
    async initiate() { return {action:{type:"complete"}}; },
    async verify(attempt) {
      assertMatch(attempt.provider === "COD" && Number.isSafeInteger(attempt.amount) && attempt.amount > 0);
      return {state:"DUE",raw:{collection:"on_delivery"}};
    },
    refund:merchantRefund,
  };
}
