import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export const guestDigest = token => createHash("sha256").update(token).digest("hex");
export function matchesGuest(hash,token) {
  return /^[a-f0-9]{64}$/.test(hash ?? "") && /^[a-f0-9]{64}$/.test(token ?? "") &&
    timingSafeEqual(Buffer.from(hash,"hex"),Buffer.from(guestDigest(token),"hex"));
}

// A lost first response must not strand a guest's committed order. Only an
// exact checkout replay can recover its cookie; the UUID or email alone cannot.
// The server stores neither the capability nor the HMAC input as a bearer token.
export function checkoutCapability(secret,number,body) {
  const pick=(data,keys)=>keys.map(k=>data[k] ?? "");
  const replay=[
    "GLITCH/guest-checkout/v1",number,body.checkoutKey,
    pick(body.contact,["fullName","email","countryCode","number"]),
    pick(body.address,["provinceId","districtId","municipalityId","ward","street","landmark"]),
    body.items.map(i=>[i.variantId,i.quantity]).sort((a,b)=>a[0]-b[0]),
    body.shippingMethod,body.provider,body.promoCode ?? "",
  ];
  return createHmac("sha256",secret).update(JSON.stringify(replay)).digest("hex");
}
