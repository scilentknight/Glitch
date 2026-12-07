import { z } from "zod";
import { HttpError, json, route } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { rateLimit, clientIp } from "@/lib/rateLimit";
import { validateEmail, normalizeEmail } from "@/lib/validation/formValidation";

/**
 * @swagger
 * /api/v1/drops/subscribe:
 *   post:
 *     tags: [Drops]
 *     summary: Subscribe a mailbox to one upcoming drop; duplicate requests are idempotent
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: {type: object, required: [dropId, email], properties: {dropId: {type: integer, minimum: 1}, email: {type: string, format: email}}}
 *           example: {dropId: 1, email: collector@example.com}
 *     responses:
 *       200: {description: Subscription recorded, content: {application/json: {schema: {type: object, properties: {subscribed: {type: boolean, example: true}}}}}}
 *       400: {description: Malformed JSON}
 *       404: {description: Drop is unavailable}
 *       409: {description: Release has already started}
 *       415: {description: Use application/json}
 *       422: {description: Invalid subscription, content: {application/json: {schema: {$ref: '#/components/schemas/ValidationError'}}}}
 *       429: {description: Too many subscriptions}
 */
export const POST = route(async (req) => {
  await rateLimit(`drop-subscribe:${clientIp(req)}`, 15, 600);
  const { dropId, email: raw } = z
    .object({ dropId: z.number().int().positive().max(2147483647), email: z.string().max(191) })
    .strict()
    .parse(await json(req));
  const errors = validateEmail(raw);
  if (errors.length) throw new HttpError(422, "Check your email address.", { email: errors });
  const email = normalizeEmail(raw);
  await prisma.$transaction(async (tx) => {
    const [drop] =
      await tx.$queryRaw`SELECT enabled, startsAt FROM \`Drop\` WHERE id=${dropId} FOR UPDATE`;
    if (!drop?.enabled) throw new HttpError(404, "Drop not found.");
    if (drop.startsAt.getTime() <= Date.now())
      throw new HttpError(409, "This drop has already launched.");
    await tx.dropSubscriber.upsert({
      where: { dropId_email: { dropId, email } },
      update: {},
      create: { dropId, email },
    });
  });
  return { subscribed: true };
});
