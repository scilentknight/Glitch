import { z } from "zod";
import { json, parse } from "@/lib/api";
import { adminRoute } from "@/lib/admin/http";
import { resources, idSchema } from "@/lib/admin/policies";
import { readAdmin } from "@/lib/admin/queries";
import { removeAdmin, saveAdmin } from "@/lib/admin/mutations";

/**
 * @swagger
 * components:
 *   schemas:
 *     AdminOrderUpdate: {type: object,required: [status,expectedStatus],properties: {expectedStatus: {type: string},status: {type: string},note: {type: string}},example: {expectedStatus: CONFIRMED,status: PACKED,note: Ready for dispatch}}
 *     AdminStockUpdate: {type: object,required: [stock,lowStockThreshold,reason,updatedAt],properties: {stock: {type: integer,minimum: 0},lowStockThreshold: {type: integer,minimum: 0},reason: {type: string},updatedAt: {type: string,format: date-time}},example: {stock: 12,lowStockThreshold: 4,reason: Physical count,updatedAt: '2026-01-03T08:30:00Z'}}
 * /api/v1/admin/{resource}/{id}:
 *   parameters: [{$ref: '#/components/parameters/AdminResource'},{$ref: '#/components/parameters/AdminId'}]
 *   get:
 *     tags: [Admin]
 *     summary: Get a single record with child details and current revision
 *     security: [{bearerAuth: []}]
 *     responses:
 *       200: {description: Resource detail,content: {application/json: {schema: {type: object,additionalProperties: true},example: {id: 1,name: Outerwear,slug: outerwear,position: 1,visible: true}}}}
 *       404: {description: No record or no detail view}
 *       403: {description: Admin only}
 *   put:
 *     tags: [Admin]
 *     summary: Replace an editable record or apply a revision-checked fulfillment or stock change
 *     security: [{bearerAuth: []}]
 *     requestBody: {required: true,content: {application/json: {schema: {oneOf: [{$ref: '#/components/schemas/AdminCreate'},{$ref: '#/components/schemas/AdminOrderUpdate'},{$ref: '#/components/schemas/AdminStockUpdate'}]}}}}
 *     responses:
 *       200: {description: Saved,content: {application/json: {schema: {$ref: '#/components/schemas/AdminIdResult'}}}}
 *       409: {description: Stale revision or transition not allowed}
 *       422: {description: Invalid data,content: {application/json: {schema: {$ref: '#/components/schemas/ValidationError'}}}}
 *   delete:
 *     tags: [Admin]
 *     summary: Archive a product or remove an unused merchandising record
 *     security: [{bearerAuth: []}]
 *     responses:
 *       200: {description: Removed,content: {application/json: {schema: {$ref: '#/components/schemas/AdminIdResult'}}}}
 *       405: {description: Read-only resource}
 *       409: {description: Resource still in use}
 */
const keys = z.object({ resource: z.enum(resources), id: idSchema });
export const GET = adminRoute(async (_req, { params }) => {
  const { resource, id } = parse(keys, await params);
  return readAdmin(resource, id);
});
export const PUT = adminRoute(async (req, { params }) => {
  const { resource, id } = parse(keys, await params);
  return saveAdmin(resource, id, await json(req));
});
export const DELETE = adminRoute(async (_req, { params }) => {
  const { resource, id } = parse(keys, await params);
  return removeAdmin(resource, id);
});
