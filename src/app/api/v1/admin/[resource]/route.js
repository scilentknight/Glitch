import { z } from "zod";
import { json, parse } from "@/lib/api";
import { adminRoute } from "@/lib/admin/http";
import { listAdmin } from "@/lib/admin/queries";
import { saveAdmin } from "@/lib/admin/mutations";
import { resources } from "@/lib/admin/policies";

/**
 * @swagger
 * components:
 *   parameters:
 *     AdminResource: {in: path, name: resource, required: true, schema: {type: string, enum: [products, categories, attributes, attributeValues, drops, banners, sections, orders, customers, inventory, movements, uploads, delivery, addresses]}, example: products}
 *     AdminId: {in: path, name: id, required: true, schema: {type: integer, minimum: 1}, example: 1}
 *   schemas:
 *     AdminIdResult: {type: object, required: [id], properties: {id: {type: integer, example: 1}}}
 *     AdminVariant:
 *       type: object
 *       required: [options,sku,price,stock]
 *       properties: {id: {type: integer},options: {type: array,minItems: 1,items: {type: object,required: [attributeId,valueId],properties: {attributeId: {type: integer},valueId: {type: integer}}},description: One existing value per attribute; every variant uses the same attributes},image: {type: string,nullable: true,description: Optional local main image},images: {type: array,maxItems: 12,items: {type: object,properties: {url: {type: string},alt: {type: string}}},description: Optional variant gallery},sku: {type: string},price: {type: integer,minimum: 1,description: Integer paisa},stock: {type: integer,minimum: 0},lowStockThreshold: {type: integer},updatedAt: {type: string,format: date-time}}
 *     AdminProduct:
 *       type: object
 *       required: [name,slug,categoryId,description,status,images,variants]
 *       properties:
 *         name: {type: string, example: Field Shell}
 *         slug: {type: string, example: field-shell}
 *         categoryId: {type: integer, example: 1}
 *         description: {type: string, example: Water-resistant ripstop shell}
 *         status: {type: string,enum: [ACTIVE,DRAFT,ARCHIVED]}
 *         seoTitle: {type: string,nullable: true}
 *         seoDescription: {type: string,nullable: true}
 *         updatedAt: {type: string,format: date-time,description: Required revision from GET when editing}
 *         images: {type: array,items: {type: object,properties: {url: {type: string},alt: {type: string}}}}
 *         variants: {type: array,items: {$ref: '#/components/schemas/AdminVariant'}}
 *     AdminCategory: {type: object,required: [name,slug,position,visible],properties: {name: {type: string},slug: {type: string},code: {type: string,nullable: true,description: Blank generates CAT-00000},description: {type: string,nullable: true},image: {type: string,nullable: true},banner: {type: string,nullable: true},parentId: {type: integer,nullable: true,description: Null makes a root; cycles are rejected},position: {type: integer},visible: {type: boolean}},example: {name: T-Shirts,slug: men-t-shirts,parentId: 2,position: 1,visible: true}}
 *     AdminAttribute: {type: object,required: [name,position],properties: {name: {type: string,maxLength: 100},position: {type: integer}},example: {name: Size,position: 0}}
 *     AdminAttributeValue: {type: object,required: [attributeId,value,position],properties: {attributeId: {type: integer},value: {type: string,maxLength: 100},position: {type: integer}},example: {attributeId: 1,value: XL,position: 3}}
 *     AdminBanner: {type: object,required: [title,href,position,visible],properties: {title: {type: string},subtitle: {type: string},image: {type: string},href: {type: string,example: '/#catalog'},position: {type: integer},visible: {type: boolean}}}
 *     AdminSection: {type: object,required: [title,key,position,visible],properties: {title: {type: string},key: {type: string,enum: [collections,catalog,drops]},position: {type: integer},visible: {type: boolean}}}
 *     AdminDrop: {type: object,required: [name,startsAt,enabled,productIds],properties: {name: {type: string},banner: {type: string},description: {type: string},startsAt: {type: string,format: date-time},endsAt: {type: string,format: date-time,nullable: true},enabled: {type: boolean},productIds: {type: array,items: {type: integer}}}}
 *     AdminCreate: {oneOf: [{$ref: '#/components/schemas/AdminProduct'},{$ref: '#/components/schemas/AdminCategory'},{$ref: '#/components/schemas/AdminAttribute'},{$ref: '#/components/schemas/AdminAttributeValue'},{$ref: '#/components/schemas/AdminBanner'},{$ref: '#/components/schemas/AdminSection'},{$ref: '#/components/schemas/AdminDrop'}]}
 *     AdminTable:
 *       type: object
 *       properties: {rows: {type: array, items: {type: object,additionalProperties: true}},total: {type: integer},page: {type: integer},pageSize: {type: integer}}
 *       example: {rows: [{id: 1,name: Outerwear,slug: outerwear,visible: true,position: 1}],total: 1,page: 1,pageSize: 20}
 * /api/v1/admin/{resource}:
 *   parameters: [{$ref: '#/components/parameters/AdminResource'}]
 *   get:
 *     tags: [Admin]
 *     summary: Page, search, sort and filter an operations table
 *     security: [{bearerAuth: []}]
 *     parameters:
 *       - {in: query,name: q,schema: {type: string}}
 *       - {in: query,name: page,schema: {type: integer,default: 1}}
 *       - {in: query,name: pageSize,schema: {type: integer,maximum: 100,default: 20}}
 *       - {in: query,name: sort,schema: {type: string},description: Resource-specific sortable column}
 *       - {in: query,name: dir,schema: {type: string,enum: [asc,desc]}}
 *       - {in: query,name: categoryId,schema: {type: integer},description: Includes subcategories}
 *       - {in: query,name: attributeId,schema: {type: integer},description: attributeValues only}
 *       - {in: query,name: provinceId,schema: {type: integer}}
 *       - {in: query,name: districtId,schema: {type: integer}}
 *       - {in: query,name: variantId,schema: {type: integer}}
 *       - {in: query,name: userId,schema: {type: integer}}
 *       - {in: query,name: low,schema: {type: string,enum: ['0','1']}}
 *       - {in: query,name: visible,schema: {type: string,enum: ['0','1']}}
 *       - {in: query,name: level,schema: {type: string,enum: [provinces,districts,municipalities]}}
 *       - {in: query,name: status,schema: {type: string},example: ACTIVE}
 *     responses:
 *       200: {description: Matching rows and count,content: {application/json: {schema: {$ref: '#/components/schemas/AdminTable'}}}}
 *       401: {description: Sign in required}
 *       403: {description: Admin only}
 *       422: {description: Invalid query,content: {application/json: {schema: {$ref: '#/components/schemas/ValidationError'}}}}
 *   post:
 *     tags: [Admin]
 *     summary: Create a product, category, drop, banner or homepage section
 *     security: [{bearerAuth: []}]
 *     requestBody: {required: true,content: {application/json: {schema: {$ref: '#/components/schemas/AdminCreate'}}}}
 *     responses:
 *       201: {description: Created record,content: {application/json: {schema: {$ref: '#/components/schemas/AdminIdResult'}}}}
 *       403: {description: Admin only}
 *       409: {description: Duplicate value}
 *       422: {description: Policy violations,content: {application/json: {schema: {$ref: '#/components/schemas/ValidationError'}}}}
 */
export const dynamic = "force-dynamic";
export const GET = adminRoute(async (req, { params }) => {
  return listAdmin(
    parse(z.enum(resources), (await params).resource),
    Object.fromEntries(new URL(req.url).searchParams),
  );
});
export const POST = adminRoute(async (req, { params }) => {
  return Response.json(
    await saveAdmin(parse(z.enum(resources), (await params).resource), null, await json(req)),
    { status: 201 },
  );
});
