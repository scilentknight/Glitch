import { route } from "@/lib/api";
import { addressResponse } from "@/lib/address";

/**
 * @swagger
 * /api/v1/address/municipalities:
 *   get:
 *     tags: [Address]
 *     summary: List municipalities for a district
 *     parameters:
 *       - in: query
 *         name: districtId
 *         required: true
 *         schema: {type: integer, minimum: 1, example: 27}
 *     responses:
 *       200:
 *         description: Municipalities belonging to the district, sorted by name
 *         headers:
 *           Cache-Control: {schema: {type: string, example: "public, s-maxage=86400, stale-while-revalidate=86400"}}
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 type: object
 *                 required: [id, name, districtId, municipalityType, wardCount]
 *                 properties:
 *                   id: {type: integer, example: 307}
 *                   name: {type: string, example: Kathmandu Metropolitan City}
 *                   districtId: {type: integer, example: 27}
 *                   municipalityType: {type: string, enum: [METROPOLITAN, SUB_METROPOLITAN, MUNICIPALITY, RURAL_MUNICIPALITY]}
 *                   wardCount: {type: integer, example: 32}
 *       422: {description: Missing or invalid districtId, content: {application/json: {schema: {$ref: '#/components/schemas/ValidationError'}}}}
 */
export const GET = route((req) => addressResponse("municipalities", req));
