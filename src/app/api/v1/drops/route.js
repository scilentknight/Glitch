import { route } from "@/lib/api";
import { getDropPage } from "@/lib/catalog";

/**
 * @swagger
 * /api/v1/drops:
 *   get:
 *     tags: [Drops]
 *     summary: Release calendar with time-derived status
 *     parameters:
 *       - {in: query, name: status, schema: {type: string, enum: [LIVE, UPCOMING, PAST]}}
 *       - {in: query, name: page, schema: {type: integer, minimum: 1, maximum: 10000, default: 1}}
 *     responses:
 *       200:
 *         description: Twelve enabled releases per page, soonest first for UPCOMING and newest first otherwise. Each includes up to four product previews.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 page: {type: integer, example: 1}
 *                 pageSize: {type: integer, example: 12}
 *                 total: {type: integer}
 *                 nextChange: {type: string, format: date-time, nullable: true, description: Next scheduled start or end}
 *                 drops:
 *                   type: array
 *                   items:
 *                     type: object
 *                     properties:
 *                       id: {type: integer}
 *                       name: {type: string}
 *                       description: {type: string, nullable: true}
 *                       banner: {type: string, nullable: true}
 *                       startsAt: {type: string, format: date-time}
 *                       endsAt: {type: string, format: date-time, nullable: true}
 *                       status: {type: string, enum: [LIVE, UPCOMING, PAST]}
 *                       products: {type: array, items: {type: object, properties: {productId: {type: integer}, product: {type: object, properties: {slug: {type: string}, name: {type: string}}}}}}
 *       422: {description: Invalid status, content: {application/json: {schema: {$ref: '#/components/schemas/ValidationError'}}}}
 */
export const GET = route((req) => getDropPage(Object.fromEntries(new URL(req.url).searchParams)));
