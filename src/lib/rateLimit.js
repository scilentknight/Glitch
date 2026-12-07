import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { HttpError } from "@/lib/api";

/**
 * Increment a shared MySQL fixed-window counter. Keys are digests so neither
 * client IPs nor email addresses are retained in the limiter.
 * @param {string} key Action plus client identifier.
 * @param {number} max Allowed requests in one window.
 * @param {number} seconds Window duration in seconds.
 * @returns {Promise<void>}
 */
export async function rateLimit(key, max, seconds) {
  const now = Date.now();
  const period = seconds * 1000;
  const window = Math.floor(now / period);
  const digest = createHash("sha256").update(`${key}\0${window}`).digest("hex");
  const expires = new Date((window + 1) * period);
  const count = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`INSERT INTO RateLimit (\`key\`, count, expiresAt, createdAt, updatedAt)
      VALUES (${digest}, 1, ${expires}, NOW(3), NOW(3))
      ON DUPLICATE KEY UPDATE count = LEAST(count + 1, ${max + 1}), updatedAt = NOW(3)`;
    return (await tx.rateLimit.findUniqueOrThrow({ where: { key: digest }, select: { count: true } })).count;
  });
  if (Math.random() < 0.01) {
    await prisma.$executeRaw`DELETE FROM RateLimit WHERE expiresAt < NOW(3) LIMIT 500`;
  }
  if (count > max) {
    throw new HttpError(429, `Too many requests. Try again in ${Math.max(1, Math.ceil((expires - now) / 1000))} seconds.`);
  }
}

/**
 * Trust only X-Real-IP set (not appended) by the configured reverse proxy.
 * Direct local connections without a proxy share a bucket.
 * @param {Request} request
 * @returns {string}
 */
export function clientIp(request) {
  return request.headers.get("x-real-ip")?.slice(0, 64) || "direct";
}
