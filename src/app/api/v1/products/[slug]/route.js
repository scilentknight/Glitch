import { HttpError, route } from "@/lib/api";
import { getProduct } from "@/lib/catalog";

/**
 * @swagger
 * /api/v1/products/{slug}:
 *   get:
 *     tags: [Products]
 *     summary: Get the published product, ordered gallery, and all SKU options
 *     parameters: [{in: path, name: slug, required: true, schema: {type: string}, example: signal-shell}]
 *     responses:
 *       200:
 *         description: Active product in a visible category
 *         content:
 *           application/json:
 *             schema: {type: object, properties: {product: {$ref: '#/components/schemas/CatalogProduct'}}}
 *       404: {description: Product unavailable, content: {application/json: {schema: {$ref: '#/components/schemas/ValidationError'}}}}
 */
export const GET = route(async (_req, { params }) => {
  const { slug } = await params;
  const product = await getProduct(slug);
  if (!product) throw new HttpError(404, "Product not found.");
  return { product };
});
