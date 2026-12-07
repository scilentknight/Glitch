import { route } from "@/lib/api";
import { orderDetails } from "@/lib/orders";

/**
 * @swagger
 * /api/v1/orders/{number}:
 *   get:
 *     tags: [Orders]
 *     summary: Read immutable order details and tracking timeline
 *     description: Requires the owner's account or the httpOnly capability cookie issued at guest checkout.
 *     security: [{}, {bearerAuth: []}]
 *     parameters: [{in: path, name: number, required: true, schema: {type: string, example: GL-3FAB41CDE178D0C8}}]
 *     responses:
 *       200: {description: Order details, content: {application/json: {schema: {$ref: '#/components/schemas/OwnedOrder'}}}}
 *       404: {description: Order not found or not owned by this browser}
 */
export const GET = route(async(req,ctx)=>orderDetails(req,(await ctx.params).number));
