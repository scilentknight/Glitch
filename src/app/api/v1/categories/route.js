import { route } from "@/lib/api";
import { getCategories } from "@/lib/catalog";

/**
 * @swagger
 * /api/v1/categories:
 *   get:
 *     tags: [Products]
 *     summary: List visible collections in the merchant's order
 *     responses:
 *       200:
 *         description: Each collection includes its published product count and lead image (empty when unavailable).
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 categories:
 *                   type: array
 *                   items:
 *                     allOf:
 *                       - {$ref: '#/components/schemas/CatalogCategory'}
 *                       - {type: object, properties: {count: {type: integer}, image: {type: string}, alt: {type: string}}}
 *             example: {categories: [{id: 1, name: Outerwear, slug: outerwear, count: 1, image: /editorial/shell.webp, alt: Signal Shell}]}
 */
export const GET = route(async () => ({ categories: await getCategories() }));
