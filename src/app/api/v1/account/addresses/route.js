import { addresses,saveAddress,pageParam } from "@/lib/account";
import { requireUser } from "@/lib/auth";
import { json,route } from "@/lib/api";
/**
 * @swagger
 * components:
 *   schemas:
 *     SavedAddressInput:
 *       type: object
 *       required: [fullName,countryCode,number,provinceId,districtId,municipalityId,ward,street]
 *       properties:
 *         fullName: {type: string,example: Ram Thapa}
 *         countryCode: {type: string,example: '+977'}
 *         number: {type: string,example: '9812345678'}
 *         provinceId: {type: integer,example: 3}
 *         districtId: {type: integer,example: 27}
 *         municipalityId: {type: integer,example: 307}
 *         ward: {type: integer,example: 4}
 *         street: {type: string,example: Baluwatar}
 *         landmark: {type: string,example: Opposite the school}
 *     SavedAddress:
 *       allOf:
 *         - {$ref: '#/components/schemas/SavedAddressInput'}
 *         - {type: object,properties: {id: {type: integer},phone: {type: string},province: {type: object},district: {type: object},municipality: {type: object}}}
 * /api/v1/account/addresses:
 *   get:
 *     tags: [Account]
 *     summary: List your saved addresses (25 per page)
 *     security: [{bearerAuth: []}]
 *     parameters: [{in: query,name: page,schema: {type: integer,default: 1}}]
 *     responses:
 *       200: {description: Address book, content: {application/json: {schema: {type: object,properties: {addresses: {type: array,items: {$ref: '#/components/schemas/SavedAddress'}}}}}}}
 *       401: {description: Sign in required}
 *   post:
 *     tags: [Account]
 *     summary: Save a verified Nepal delivery address
 *     security: [{bearerAuth: []}]
 *     requestBody: {required: true,content: {application/json: {schema: {$ref: '#/components/schemas/SavedAddressInput'}}}}
 *     responses:
 *       201: {description: Saved address,content: {application/json: {schema: {type: object,properties: {address: {$ref: '#/components/schemas/SavedAddress'}}}}}}
 *       401: {description: Sign in required}
 *       422: {description: Address check failed,content: {application/json: {schema: {$ref: '#/components/schemas/ValidationError'}}}}
 */
export const GET=route(async req=>Response.json({addresses:await addresses((await requireUser(req)).id,pageParam(req))}));
export const POST=route(async req=>Response.json({address:await saveAddress((await requireUser(req)).id,await json(req))},{status:201}));
