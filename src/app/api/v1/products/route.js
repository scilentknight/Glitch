import { route } from "@/lib/api";
import { catalogQuery, listProducts } from "@/lib/catalog";

/**
 * @swagger
 * components:
 *   schemas:
 *     CatalogCategory:
 *       type: object
 *       properties: {id: {type: integer}, name: {type: string}, slug: {type: string}}
 *     CatalogImage:
 *       type: object
 *       properties: {url: {type: string}, alt: {type: string}}
 *     CatalogVariant:
 *       type: object
 *       properties:
 *         id: {type: integer}
 *         sku: {type: string}
 *         color: {type: string}
 *         size: {type: string}
 *         price: {type: integer, description: Nepalese paisa}
 *         stock: {type: integer}
 *         lowStockThreshold: {type: integer}
 *     CatalogProduct:
 *       type: object
 *       properties:
 *         id: {type: integer}
 *         slug: {type: string}
 *         name: {type: string}
 *         description: {type: string}
 *         categoryId: {type: integer}
 *         category: {$ref: '#/components/schemas/CatalogCategory'}
 *         seoTitle: {type: string, nullable: true}
 *         seoDescription: {type: string, nullable: true}
 *         option1Name: {type: string}
 *         option2Name: {type: string}
 *         images: {type: array, items: {$ref: '#/components/schemas/CatalogImage'}}
 *         variants: {type: array, items: {$ref: '#/components/schemas/CatalogVariant'}}
 * /api/v1/products:
 *   get:
 *     tags: [Products]
 *     summary: Page through published products matching a single variant's filters
 *     parameters:
 *       - {in: query, name: q, schema: {type: string, maxLength: 100}, example: Signal, description: Name/category/SKU prefix}
 *       - {in: query, name: category, schema: {type: string}, description: Category slug}
 *       - {in: query, name: color, schema: {type: string}}
 *       - {in: query, name: size, schema: {type: string}}
 *       - {in: query, name: minPrice, schema: {type: integer, minimum: 0}, description: Inclusive paisa}
 *       - {in: query, name: maxPrice, schema: {type: integer, minimum: 0}, description: Inclusive paisa}
 *       - {in: query, name: inStock, schema: {type: string, enum: ['1']}}
 *       - {in: query, name: drop, schema: {type: integer, minimum: 1}, description: Enabled launched release ID}
 *       - {in: query, name: page, schema: {type: integer, minimum: 1, maximum: 10000, default: 1}}
 *       - {in: query, name: sort, schema: {type: string, enum: [newest, price-asc, price-desc], default: newest}}
 *     responses:
 *       200:
 *         description: Up to twelve products with minimum matching variant prices in paisa.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 products:
 *                   type: array
 *                   items:
 *                     allOf:
 *                       - {$ref: '#/components/schemas/CatalogProduct'}
 *                       - {type: object, properties: {displayPrice: {type: integer}}}
 *                 page: {type: integer}
 *                 pageSize: {type: integer, example: 12}
 *                 total: {type: integer}
 *       422: {description: Invalid filters, content: {application/json: {schema: {$ref: '#/components/schemas/ValidationError'}}}}
 */
export const GET = route((req) =>
  listProducts(catalogQuery.parse(Object.fromEntries(new URL(req.url).searchParams))),
);
