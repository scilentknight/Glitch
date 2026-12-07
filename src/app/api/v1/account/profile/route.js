import { saveProfile } from "@/lib/account";
import { requireUser } from "@/lib/auth";
import { json,route } from "@/lib/api";
/**
 * @swagger
 * components:
 *   schemas:
 *     ProfileEdit:
 *       type: object
 *       required: [firstName,lastName,countryCode,number]
 *       properties:
 *         firstName: {type: string,example: Ram}
 *         lastName: {type: string,example: Thapa}
 *         countryCode: {type: string,example: '+977'}
 *         number: {type: string,example: '9812345678'}
 * /api/v1/account/profile:
 *   patch:
 *     tags: [Account]
 *     summary: Update the current user's name and phone
 *     security: [{bearerAuth: []}]
 *     requestBody:
 *       required: true
 *       content: {application/json: {schema: {$ref: '#/components/schemas/ProfileEdit'}}}
 *     responses:
 *       200:
 *         description: Updated account
 *         content:
 *           application/json:
 *             schema: {type: object, properties: {user: {$ref: '#/components/schemas/ProfileEdit'}}}
 *       401: {description: Sign in required}
 *       422: {description: Invalid profile, content: {application/json: {schema: {$ref: '#/components/schemas/ValidationError'}}}}
 */
export const PATCH=route(async req=>Response.json({user:await saveProfile((await requireUser(req)).id,await json(req))}));
