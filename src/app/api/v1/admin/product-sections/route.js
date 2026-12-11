import { json } from "@/lib/api";
import { adminRoute } from "@/lib/admin/http";
import { changeSections, sectionCatalog } from "@/lib/admin/sections";

/**
 * @swagger
 * components:
 *   schemas:
 *     ProductSectionChange: {type: object,required: [productIds,valueIds],properties: {productIds: {type: array,minItems: 1,maxItems: 500,items: {type: integer}},valueIds: {type: array,minItems: 1,maxItems: 50,items: {type: integer},description: Values of the "Product Section" attribute}},example: {productIds: [1,2,3],valueIds: [8,9]}}
 *     ProductSectionResult: {type: object,properties: {products: {type: integer},sections: {type: integer},changed: {type: integer,description: Pairs added or removed},unchanged: {type: integer,description: Pairs that already existed}}}
 * /api/v1/admin/product-sections:
 *   get:
 *     tags: [Admin]
 *     summary: Homepage sections, the values of the "Product Section" attribute
 *     security: [{bearerAuth: []}]
 *     responses:
 *       200: {description: 'The section attribute with product counts, or null when it has not been created'}
 *       401: {description: Sign in required}
 *       403: {description: Administrator role required}
 *   post:
 *     tags: [Admin]
 *     summary: Add products to homepage sections, keeping their other sections
 *     security: [{bearerAuth: []}]
 *     requestBody: {required: true,content: {application/json: {schema: {$ref: '#/components/schemas/ProductSectionChange'}}}}
 *     responses:
 *       200: {description: Saved; existing pairs are skipped,content: {application/json: {schema: {$ref: '#/components/schemas/ProductSectionResult'}}}}
 *       401: {description: Sign in required}
 *       403: {description: Administrator role required}
 *       409: {description: The Product Section attribute does not exist}
 *       422: {description: Unknown products or sections}
 *   delete:
 *     tags: [Admin]
 *     summary: Remove products from homepage sections
 *     security: [{bearerAuth: []}]
 *     requestBody: {required: true,content: {application/json: {schema: {$ref: '#/components/schemas/ProductSectionChange'}}}}
 *     responses:
 *       200: {description: Removed,content: {application/json: {schema: {$ref: '#/components/schemas/ProductSectionResult'}}}}
 *       401: {description: Sign in required}
 *       403: {description: Administrator role required}
 *       409: {description: The Product Section attribute does not exist}
 *       422: {description: Unknown products or sections}
 */
export const dynamic = "force-dynamic";
export const GET = adminRoute(async () => {
  const attribute = await sectionCatalog();
  return {
    attribute: attribute && {
      id: attribute.id,
      name: attribute.name,
      values: attribute.values.map(({ _count, ...v }) => ({ ...v, products: _count.sections })),
    },
  };
});
export const POST = adminRoute(async (req) => changeSections(await json(req), "add"));
export const DELETE = adminRoute(async (req) => changeSections(await json(req), "remove"));
