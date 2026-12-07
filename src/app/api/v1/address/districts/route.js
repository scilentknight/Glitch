import { route } from "@/lib/api";
import { addressResponse } from "@/lib/address";

/**
 * @swagger
 * /api/v1/address/districts:
 *   get:
 *     tags: [Address]
 *     summary: List districts for a province
 *     parameters:
 *       - in: query
 *         name: provinceId
 *         required: true
 *         schema: {type: integer, minimum: 1, example: 3}
 *     responses:
 *       200:
 *         description: Districts belonging to the province, sorted by name
 *         headers:
 *           Cache-Control: {schema: {type: string, example: "public, s-maxage=86400, stale-while-revalidate=86400"}}
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 type: object
 *                 required: [id, name, provinceId]
 *                 properties:
 *                   id: {type: integer, example: 27}
 *                   name: {type: string, example: Kathmandu}
 *                   provinceId: {type: integer, example: 3}
 *       422: {description: Missing or invalid provinceId, content: {application/json: {schema: {$ref: '#/components/schemas/ValidationError'}}}}
 */
export const GET = route((req) => addressResponse("districts", req));
