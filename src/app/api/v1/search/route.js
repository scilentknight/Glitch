import { z } from "zod";
import { route } from "@/lib/api";
import { getCategories, listProducts } from "@/lib/catalog";

/**
 * @swagger
 * /api/v1/search:
 *   get:
 *     tags: [Products]
 *     summary: Suggest matching collections and products
 *     parameters: [{in: query, name: q, required: true, schema: {type: string, minLength: 1, maxLength: 100}, example: Sig}]
 *     responses:
 *       200:
 *         description: Up to three category matches and five product prefix matches; total counts matching products.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 categories: {type: array, items: {$ref: '#/components/schemas/CatalogCategory'}}
 *                 products: {type: array, items: {type: object, properties: {name: {type: string}, slug: {type: string}}}}
 *                 total: {type: integer}
 *       422: {description: Missing or invalid query, content: {application/json: {schema: {$ref: '#/components/schemas/ValidationError'}}}}
 */
export const GET = route(async (req) => {
  const { q } = z
    .object({ q: z.string().trim().min(1).max(100) })
    .parse(Object.fromEntries(new URL(req.url).searchParams));
  const [all, { products, total }] = await Promise.all([getCategories(), listProducts({ q })]);
  return {
    categories: all
      .filter((c) => c.name.toLowerCase().includes(q.toLowerCase()))
      .slice(0, 3)
      .map(({ id, name, slug }) => ({ id, name, slug })),
    products: products.slice(0, 5).map(({ name, slug }) => ({ name, slug })),
    total,
  };
});
