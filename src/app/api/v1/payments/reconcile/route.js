import { route } from "@/lib/api";
import { recheck } from "@/lib/orders";

/**
 * @swagger
 * /api/v1/payments/reconcile:
 *   post:
 *     tags: [Payments]
 *     summary: Recover an interrupted return by querying the provider directly
 *     description: Rechecks the most recent active electronic attempt including captured or refunding payments. A background worker also checks unresolved and superseded attempts. COD never calls a gateway. Requires the owner account or guest cookie.
 *     security: [{}, {bearerAuth: []}]
 *     requestBody: {required: true, content: {application/json: {schema: {type: object, required: [number], properties: {number: {type: string, example: GL-3FAB41CDE178D0C8}}}}}}
 *     responses:
 *       200: {description: Current order, content: {application/json: {schema: {$ref: '#/components/schemas/OwnedOrder'}}}}
 *       404: {description: Unknown order or no access}
 *       422: {description: Invalid input, content: {application/json: {schema: {$ref: '#/components/schemas/ValidationError'}}}}
 *       502: {description: Gateway temporarily unavailable}
 *       503: {description: Gateway credentials are unavailable}
 */
export const POST = route(recheck);
