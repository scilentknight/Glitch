import { wishlist,setWish,pageParam } from "@/lib/account";
import { requireUser } from "@/lib/auth";
import { json,route } from "@/lib/api";
/**
 * @swagger
 * components:
 *   schemas:
 *     WishProduct:
 *       type: object
 *       required: [productId]
 *       properties: {productId: {type: integer,minimum: 1,example: 1}}
 * /api/v1/account/wishlist:
 *   get:
 *     tags: [Account]
 *     summary: List your saved products (25 per page)
 *     security: [{bearerAuth: []}]
 *     parameters: [{in: query,name: page,schema: {type: integer,default: 1}}]
 *     responses:
 *       200:
 *         description: Published wishlist products
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 products:
 *                   type: array
 *                   items: {type: object,properties: {id: {type: integer},name: {type: string},slug: {type: string},images: {type: array,items: {type: object}},variants: {type: array,items: {type: object}}}}
 *       401: {description: Sign in required}
 *   put:
 *     tags: [Account]
 *     summary: Add a published product once
 *     security: [{bearerAuth: []}]
 *     requestBody: {required: true,content: {application/json: {schema: {$ref: '#/components/schemas/WishProduct'}}}}
 *     responses:
 *       204: {description: Saved}
 *       401: {description: Sign in required}
 *       404: {description: Product unavailable}
 *       422: {description: Invalid product,content: {application/json: {schema: {$ref: '#/components/schemas/ValidationError'}}}}
 *   delete:
 *     tags: [Account]
 *     summary: Remove a product from the wishlist
 *     security: [{bearerAuth: []}]
 *     requestBody: {required: true,content: {application/json: {schema: {$ref: '#/components/schemas/WishProduct'}}}}
 *     responses:
 *       204: {description: Removed}
 *       401: {description: Sign in required}
 *       422: {description: Invalid product,content: {application/json: {schema: {$ref: '#/components/schemas/ValidationError'}}}}
 */
export const GET=route(async req=>Response.json({products:await wishlist((await requireUser(req)).id,pageParam(req))}));
const mutate=add=>route(async req=>{
  await setWish((await requireUser(req)).id,await json(req),add);
  return new Response(null,{status:204});
});
export const PUT=mutate(true);
export const DELETE=mutate(false);
