/** All amounts are whole Nepalese paisa, including delivery and discounts. */
export const shippingRates = Object.freeze({ STANDARD: 15000, EXPRESS: 30000 });

/**
 * Quote a basket without floats or trusting amounts supplied by the browser.
 * @param {number} subtotal Merchandise subtotal in paisa.
 * @param {'STANDARD'|'EXPRESS'} [shippingMethod]
 * @param {string} [promoCode]
 * @returns {{subtotal:number, shipping:number, discount:number, total:number}}
 */
export function quote(subtotal, shippingMethod = "STANDARD", promoCode = "") {
  if (!Number.isSafeInteger(subtotal) || subtotal < 0 || subtotal > 2147400000)
    throw new RangeError("Basket subtotal is outside the supported range.");
  if (!Object.hasOwn(shippingRates, shippingMethod)) throw new RangeError("Select a delivery method.");
  const promo = (promoCode ?? "").trim().toUpperCase();
  if (promo && promo !== "FIELD10") throw new RangeError("Promo code is not recognized.");
  const discount = promo ? Math.round(subtotal / 10) : 0;
  const shipping = shippingRates[shippingMethod];
  return { subtotal, shipping, discount, total: subtotal - discount + shipping };
}
