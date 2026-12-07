import { createHash, createHmac, randomInt, randomUUID, timingSafeEqual } from "node:crypto";
import bcrypt from "bcryptjs";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { env } from "@/lib/env";
import { HttpError, json, parse, validation } from "@/lib/api";
import { formValidation, capitalizeName, normalizePhone } from "@/lib/validation/formValidation";
import { sendMail } from "@/lib/mail";
import { clientIp, rateLimit } from "@/lib/rateLimit";

const ACCESS = "glitch_access";
const REFRESH = "glitch_refresh";
const ACCESS_TTL = 15 * 60;
const REFRESH_TTL = 30 * 24 * 3600;
const selectUser = { id: true, firstName: true, lastName: true, email: true, countryCode: true, number: true, phone: true, role: true, isVerified: true };
const emailRule = z.string().trim().toLowerCase().email().max(254);
const otpRule = z.string().regex(/^\d{6}$/, "Enter the 6-digit code.");
const verifyBody = z.object({ email: emailRule, code: otpRule });
const purposeRule = z.enum(["VERIFY", "RESET"]);
const input = z.record(z.unknown());
const encoder = new TextEncoder();
const dummyHash = "$2b$12$dTt2yFqX5FtFLQxuVEJp6OY8nYsjcsQtvMsXqP6raP3aa2vTdFO2e";
const digest = (token) => createHash("sha256").update(token).digest("hex");
const emailKey = (email) => typeof email === "string" ? email.trim().toLowerCase() : "";
const publicUser = (user) => Object.fromEntries(Object.keys(selectUser).map((field) => [field, user[field]]));
function reply(body, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store", Vary: "Cookie, Authorization" } });
}
function setCookies(response, pair) {
  const options = { httpOnly: true, secure: new URL(env.NEXT_PUBLIC_APP_URL).protocol === "https:", sameSite: "lax", path: "/" };
  response.cookies.set(ACCESS, pair?.access || "", { ...options, maxAge: pair ? ACCESS_TTL : 0 });
  response.cookies.set(REFRESH, pair?.refresh || "", { ...options, path: "/api/v1/auth", maxAge: pair ? REFRESH_TTL : 0 });
  return response;
}
function secret(kind) {
  return encoder.encode(kind === "access" ? env.JWT_ACCESS_SECRET : env.JWT_REFRESH_SECRET);
}
async function sign(user, kind, extra = {}) {
  const ttl = kind === "access" ? ACCESS_TTL : REFRESH_TTL;
  return new SignJWT({ ver: user.sessionVersion, ...extra })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" }).setSubject(String(user.id))
    .setIssuer("glitch").setAudience(`glitch:${kind}`).setIssuedAt().setJti(randomUUID())
    .setExpirationTime(Math.floor(Date.now() / 1000) + ttl).sign(secret(kind));
}
/** @param {string|undefined} token @param {'access'|'refresh'} kind @returns {Promise<object|null>} */
export async function readClaims(token, kind) {
  if (!token || token.length > 3000) return null;
  try {
    const { payload } = await jwtVerify(token, secret(kind), {
      algorithms: ["HS256"], typ: "JWT", issuer: "glitch", audience: `glitch:${kind}`,
      requiredClaims: ["sub", "exp", "jti", "iat", "ver"],
    });
    if (!/^[1-9]\d{0,9}$/.test(payload.sub) || !Number.isInteger(payload.ver)) return null;
    if (kind === "access" && !/^[0-9a-f]{64}$/.test(payload.sid || "")) return null;
    return payload;
  } catch { return null; }
}
async function cookie(name, request) {
  if (!request) return (await cookies()).get(name)?.value;
  if (request.cookies) return request.cookies.get(name)?.value;
  return (request.headers.get("cookie") || "").split(/;\s*/).find((part) => part.startsWith(`${name}=`))?.slice(name.length + 1);
}
async function accessToken(request) {
  const auth = request?.headers.get("authorization");
  return auth ? /^Bearer ([^\s]+)$/i.exec(auth)?.[1] : cookie(ACCESS, request);
}
/**
 * Validate authentication and current DB state, including logout, account
 * suspension, password change and token rotation.
 * @param {Request} [request] Omit inside a Server Component.
 * @returns {Promise<object|null>} Public user profile only.
 */
export async function currentUser(request) {
  const claims = await readClaims(await accessToken(request), "access");
  if (!claims) return null;
  const session = await prisma.refreshToken.findFirst({
    where: { userId: Number(claims.sub), hash: claims.sid, revokedAt: null, expiresAt: { gt: new Date() },
      user: { isVerified: true, deletedAt: null, sessionVersion: claims.ver } },
    select: { user: { select: selectUser } },
  });
  return session?.user ?? null;
}
/** @param {Request} [request] @param {'ADMIN'|'CUSTOMER'} [role] @returns {Promise<object>} */
export async function requireUser(request, role) {
  const user = await currentUser(request);
  if (!user) throw new HttpError(401, "Please sign in to continue.");
  if (role && user.role !== role) throw new HttpError(403, "You do not have access to this resource.");
  return user;
}
async function newSession(tx, user) {
  const refresh = await sign(user, "refresh");
  const hash = digest(refresh);
  await tx.refreshToken.create({ data: { userId: user.id, hash, expiresAt: new Date(Date.now() + REFRESH_TTL * 1000) } });
  return { refresh, access: await sign(user, "access", { sid: hash }) };
}
async function limited(request, action, handle, ipMax, idMax, seconds) {
  await rateLimit(`auth:${action}:ip:${clientIp(request)}`, ipMax, seconds);
  await rateLimit(`auth:${action}:id:${handle}`, idMax, seconds);
}
/** @param {string} email @param {'VERIFY'|'RESET'} purpose @param {string} code @returns {string} Keyed challenge digest. */
export function otpDigest(email, purpose, code) {
  return createHmac("sha256", env.JWT_REFRESH_SECRET).update(`otp:v1\0${email}\0${purpose}\0${code}`).digest("hex");
}
async function issueOtp(email, purpose, { allowExisting = false } = {}) {
  const code = String(randomInt(0, 1000000)).padStart(6, "0");
  const hash = otpDigest(email, purpose, code);
  const sent = await prisma.$transaction(async (tx) => {
    // Serialize even the first challenge, when there is no OtpToken row to lock yet.
    const users = await tx.$queryRaw`SELECT id, isVerified FROM User WHERE email = ${email} AND deletedAt IS NULL FOR UPDATE`;
    if (!users.length || (purpose === "VERIFY" && Boolean(Number(users[0].isVerified)))) return false;
    const now = new Date();
    const existing = await tx.otpToken.findUnique({ where: { email_purpose: { email, purpose } }, select: { lastSentAt: true } });
    const remaining = existing ? Math.ceil((+existing.lastSentAt + env.OTP_RESEND_SECONDS * 1000 - +now) / 1000) : 0;
    if (remaining > 0) {
      if (allowExisting) return false;
      throw new HttpError(429, `A code was sent recently. Try again in ${remaining} seconds.`);
    }
    const data = { hash, lastSentAt: now, expiresAt: new Date(+now + env.OTP_EXPIRE_SECONDS * 1000), attempts: 0 };
    await tx.otpToken.upsert({ where: { email_purpose: { email, purpose } }, create: { email, purpose, ...data }, update: data });
    return true;
  });
  if (!sent) return;
  try {
    await sendMail(email, purpose === "RESET" ? "Reset your GLITCH password" : "Verify your GLITCH email",
      `Your one-time code is:\n\n${code}\n\nIt expires in ${env.OTP_EXPIRE_SECONDS} seconds. Never share this code with anyone.`);
  } catch {
    await prisma.otpToken.deleteMany({ where: { email, purpose, hash } });
    throw new HttpError(503, "Email delivery is unavailable. Please request a new code in a moment.");
  }
}
function challenge(email) {
  return { verificationRequired: true, email, resendSeconds: env.OTP_RESEND_SECONDS, expiresIn: env.OTP_EXPIRE_SECONDS };
}
/** @param {Request} request @returns {Promise<Response>} */
export async function register(request) {
  const raw = parse(input, await json(request));
  const data = { ...raw, firstName: capitalizeName(raw.firstName), lastName: capitalizeName(raw.lastName), email: emailKey(raw.email) };
  validation(formValidation.register.validate(data));
  await limited(request, "register", data.email, 30, 5, 3600);
  const phone = normalizePhone(data.countryCode, data.number);
  const isVerified = !(env.REQUIRE_EMAIL_VERIFICATION === true || env.REQUIRE_EMAIL_VERIFICATION === "true");
  const passwordHash = await bcrypt.hash(data.password, 12);
  let user;
  try {
    user = await prisma.user.create({ data: { firstName: data.firstName, lastName: data.lastName,
      email: data.email, countryCode: data.countryCode, number: phone.slice(data.countryCode.length), phone, passwordHash, isVerified },
      select: { ...selectUser, sessionVersion: true } });
  } catch (error) {
    if (error.code !== "P2002") throw error;
    throw new HttpError(409, "An account already uses this email or phone. Sign in or recover your password.");
  }
  if (!isVerified) {
    await issueOtp(user.email, "VERIFY", { allowExisting: true });
    return reply(challenge(user.email), 201);
  }
  return setCookies(reply({ user: publicUser(user) }, 201), await newSession(prisma, user));
}
/** @param {Request} request @returns {Promise<Response>} */
export async function login(request) {
  const raw = parse(input, await json(request));
  validation(formValidation.login.validate(raw));
  const identifier = emailKey(raw.identifier);
  const phone = /^\d{10}$/.test(identifier) ? `+977${identifier}` : identifier;
  await limited(request, "login", identifier, 60, 10, 900);
  const user = await prisma.user.findFirst({ where: { deletedAt: null, OR: [{ email: identifier }, { phone }] },
    select: { ...selectUser, passwordHash: true, sessionVersion: true } });
  const match = await bcrypt.compare(raw.password, user?.passwordHash || dummyHash);
  if (!user || !match) throw new HttpError(401, "Email, phone or password is incorrect.");
  if (!user.isVerified) {
    await issueOtp(user.email, "VERIFY", { allowExisting: true });
    return reply(challenge(user.email));
  }
  return setCookies(reply({ user: publicUser(user) }), await newSession(prisma, user));
}
/** @param {Request} request @param {boolean} [forgot] @returns {Promise<Response>} */
export async function resend(request, forgot = false) {
  const schema = forgot ? z.object({ email: emailRule }) : z.object({ email: emailRule, purpose: purposeRule.default("VERIFY") });
  const { email, purpose = "RESET" } = parse(schema, await json(request));
  await limited(request, "send", email, 40, 6, 900);
  await issueOtp(email, purpose);
  return reply({ message: "If this account is eligible, a code has been emailed.", resendSeconds: env.OTP_RESEND_SECONDS, expiresIn: env.OTP_EXPIRE_SECONDS });
}
/** @param {Request} request @param {boolean} [reset] @returns {Promise<Response>} */
export async function acceptOtp(request, reset = false) {
  const raw = parse(input, await json(request));
  if (reset) validation(formValidation.reset.validate(raw));
  const { email, code } = parse(verifyBody, raw);
  await limited(request, "check", email, 90, 20, 900);
  const purpose = reset ? "RESET" : "VERIFY";
  const outcome = await prisma.$transaction(async (tx) => {
    // Lock account first everywhere to keep challenges single-use under parallel requests.
    const users = await tx.$queryRaw`SELECT id FROM User WHERE email = ${email} AND deletedAt IS NULL FOR UPDATE`;
    if (!users.length) return null;
    const otp = await tx.otpToken.findUnique({ where: { email_purpose: { email, purpose } } });
    if (!otp || otp.attempts >= 5 || otp.expiresAt <= new Date()) return null;
    if (!timingSafeEqual(Buffer.from(otp.hash, "hex"), Buffer.from(otpDigest(email, purpose, code), "hex"))) {
      // Do not throw until after commit: an incorrect attempt must persist.
      await tx.otpToken.update({ where: { id: otp.id }, data: { attempts: { increment: 1 } } });
      return null;
    }
    await tx.otpToken.deleteMany({ where: reset ? { email } : { id: otp.id } });
    const data = { isVerified: true };
    if (reset) {
      data.passwordHash = await bcrypt.hash(raw.password, 12);
      data.sessionVersion = { increment: 1 };
      await tx.refreshToken.updateMany({ where: { userId: users[0].id, revokedAt: null }, data: { revokedAt: new Date() } });
    }
    const user = await tx.user.update({ where: { id: users[0].id }, data, select: { ...selectUser, sessionVersion: true } });
    return { user: publicUser(user), pair: await newSession(tx, user) };
  }, { timeout: 15000 });
  if (!outcome) throw new HttpError(422, "Code not accepted.", { code: ["The code is incorrect, expired, or has reached five attempts. Request a new code if needed."] });
  return setCookies(reply({ user: outcome.user }), outcome.pair);
}
/** @param {Request} request @returns {Promise<Response>} */
export async function refresh(request) {
  const token = await cookie(REFRESH, request);
  const claims = await readClaims(token, "refresh");
  if (!claims) throw new HttpError(401, "Your session has expired. Sign in again.");
  const next = await prisma.$transaction(async (tx) => {
    const now = new Date();
    const used = await tx.refreshToken.updateMany({ where: { hash: digest(token), userId: Number(claims.sub), revokedAt: null,
      expiresAt: { gt: now }, user: { deletedAt: null, isVerified: true, sessionVersion: claims.ver } }, data: { revokedAt: now } });
    if (used.count !== 1) return null;
    const user = await tx.user.findUniqueOrThrow({ where: { id: Number(claims.sub) }, select: { ...selectUser, sessionVersion: true } });
    return { pair: await newSession(tx, user), user: publicUser(user) };
  });
  if (!next) throw new HttpError(401, "Your session is no longer active.");
  return setCookies(reply({ user: next.user }), next.pair);
}
/** @param {Request} request @returns {Promise<Response>} */
export async function logout(request) {
  const raw = await cookie(REFRESH, request);
  const access = await readClaims(await accessToken(request), "access");
  const hashes = [raw && digest(raw), access?.sid].filter(Boolean);
  if (hashes.length) await prisma.refreshToken.updateMany({ where: { hash: { in: hashes }, revokedAt: null }, data: { revokedAt: new Date() } });
  return setCookies(reply({ message: "Signed out." }), null);
}
/** @param {Request} request @returns {Promise<Response>} */
export async function me(request) {
  return reply({ user: await currentUser(request) });
}
