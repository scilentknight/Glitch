import { route } from "@/lib/api";
import { addressResponse } from "@/lib/address";

/**
 * @swagger
 * /api/v1/address/provinces:
 *   get:
 *     tags: [Address]
 *     summary: List Nepal provinces for delivery address cascade
 *     responses:
 *       200:
 *         description: Provinces sorted by name
 *         headers:
 *           Cache-Control: {schema: {type: string, example: "public, s-maxage=86400, stale-while-revalidate=86400"}}
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 type: object
 *                 required: [id, name]
 *                 properties:
 *                   id: {type: integer, example: 3}
 *                   name: {type: string, example: Bagmati Province}
 */
export const GET = route((req) => addressResponse("provinces", req));
