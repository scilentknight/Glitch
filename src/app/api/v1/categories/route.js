import { route } from "@/lib/api";
import { getCategories } from "@/lib/catalog";

/**
 * @swagger
 * /api/v1/categories:
 *   get:
 *     tags: [Products]
 *     summary: List reachable categories depth-first (a hidden category hides its branch)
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
 *                       - {type: object, properties: {code: {type: string, nullable: true}, description: {type: string}, parentId: {type: integer, nullable: true}, depth: {type: integer}, path: {type: array, items: {type: string}}, childCount: {type: integer}, count: {type: integer, description: Published products including subcategories}, image: {type: string}, banner: {type: string, nullable: true}, alt: {type: string}}}
 *             example: {categories: [{id: 1, name: Outerwear, slug: outerwear, code: CAT-00001, description: '', parentId: null, depth: 0, path: [], childCount: 0, count: 1, image: /editorial/shell.webp, banner: null, alt: Signal Shell}]}
 */
export const GET = route(async () => ({ categories: await getCategories() }));
