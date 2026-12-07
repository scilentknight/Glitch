import { randomInt, randomUUID } from "node:crypto";
import { test, expect } from "@playwright/test";

async function newestCode(request, email, subject) {
  let code;
  await expect.poll(async () => {
    const inbox = await (await request.get("http://127.0.0.1:8025/api/v1/messages")).json();
    const hit = inbox.messages.find(message => message.To.some(to => to.Address === email) && message.Subject.toLowerCase().includes(subject));
    if (!hit) return false;
    const message = await (await request.get(`http://127.0.0.1:8025/api/v1/message/${hit.ID}`)).json();
    code = message.Text.match(/\b\d{6}\b/)?.[0];
    return Boolean(code);
  }, { timeout: 15000 }).toBe(true);
  return code;
}

test("mail OTP, normalized profile, token rotation, password recovery and customer permissions", async ({ request }) => {
  const email = `identity-${randomUUID()}@example.test`;
  const number = `98${randomInt(10000000, 100000000)}`;
  const password = "LocalOnly@42";
  const next = "RevisedOnly!43";
  const post = (path, data) => request.post(`/api/v1/auth/${path}`, { data });
  const payload = { firstName: "  ram ", lastName: "thapa", email: email.toUpperCase(), countryCode: "+977", number, password, confirmPassword: password };
  const registration = await post("register", payload);
  expect(registration.status()).toBe(201);
  expect((await registration.json()).verificationRequired).toBe(true);
  expect((await post("resend", { email, purpose: "VERIFY" })).status()).toBe(429);
  const code = await newestCode(request, email, "verify");
  const verified = await post("verify", { email, code });
  expect(verified.ok()).toBe(true);
  expect((await verified.json()).user).toMatchObject({ firstName: "Ram", lastName: "Thapa", email, isVerified: true });
  const state = await request.storageState();
  const refresh = state.cookies.find(c => c.name === "glitch_refresh");
  expect(refresh.httpOnly).toBe(true);
  expect((await post("refresh", {})).ok()).toBe(true);
  const rotated = (await request.storageState()).cookies.find(c => c.name === "glitch_refresh");
  expect(rotated.value === refresh.value).toBe(false);
  expect((await request.get("/api/v1/admin/orders")).status()).toBe(403);
  const saved = await request.post("/api/v1/account/addresses", { data: { fullName: "ram thapa", countryCode: "+977", number, provinceId: 3, districtId: 27, municipalityId: 307, ward: 5, street: "Market Road" } });
  expect(saved.status()).toBe(201);
  expect((await saved.json()).address.fullName).toBe("Ram Thapa");
  await post("logout", {});
  expect((await post("login", { identifier: number, password })).ok()).toBe(true);
  await post("logout", {});
  expect((await post("forgot", { email })).ok()).toBe(true);
  const reset = await post("reset", { email, code: await newestCode(request, email, "reset"), password: next, confirmPassword: next });
  expect(reset.ok()).toBe(true);
  await post("logout", {});
  expect((await post("login", { identifier: email, password })).status()).toBe(401);
  expect((await post("login", { identifier: email, password: next })).ok()).toBe(true);
});
