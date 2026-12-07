import { deleteAddress,saveAddress,pathId } from "@/lib/account";
import { requireUser } from "@/lib/auth";
import { json,route } from "@/lib/api";
/**
 * @swagger
 * /api/v1/account/addresses/{id}:
 *   parameters: [{in: path,name: id,required: true,schema: {type: integer,example: 1}}]
 *   patch:
 *     tags: [Account]
 *     summary: Replace the delivery details of your saved address
 *     security: [{bearerAuth: []}]
 *     requestBody: {required: true,content: {application/json: {schema: {$ref: '#/components/schemas/SavedAddressInput'}}}}
 *     responses:
 *       200: {description: Updated address, content: {application/json: {schema: {type: object,properties: {address: {$ref: '#/components/schemas/SavedAddress'}}}}}}
 *       401: {description: Sign in required}
 *       404: {description: Address is not in this account}
 *       422: {description: Invalid address,content: {application/json: {schema: {$ref: '#/components/schemas/ValidationError'}}}}
 *   delete:
 *     tags: [Account]
 *     summary: Remove an address without changing previous orders
 *     security: [{bearerAuth: []}]
 *     responses:
 *       204: {description: Address removed}
 *       401: {description: Sign in required}
 *       404: {description: Address is not in this account}
 */
export const PATCH=route(async(req,ctx)=>Response.json({address:await saveAddress((await requireUser(req)).id,await json(req),pathId((await ctx.params).id))}));
export const DELETE=route(async(req,ctx)=>{
  await deleteAddress((await requireUser(req)).id,pathId((await ctx.params).id));
  return new Response(null,{status:204});
});
