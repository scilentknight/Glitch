import { z } from "zod";
import { route, json, parse } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { orderNumber } from "@/lib/orders";
import { refundPayment } from "@/lib/orders-payments";

/**
 * @swagger
 * /api/v1/payments/refund:
 *   post:
 *     tags: [Payments, Admin]
 *     summary: Issue a full Khalti refund for one specific capture (admin only)
 *     description: Uses the verified transaction ID. An uncertain prior refund is reconciled, never submitted twice. Refunding an extra capture does not reverse the original sale. eSewa and ConnectIPS reversals and collected COD refunds require merchant handling; unpaid COD has nothing to refund.
 *     security: [{bearerAuth: []}]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [number, transactionUuid]
 *             properties:
 *               number: {type: string, example: GL-3FAB41CDE178D0C8}
 *               transactionUuid: {type: string, example: 47c2b5508ef74ad1a54d}
 *               mobile: {type: string, description: Khalti mobile for a banking refund, example: '9812345678'}
 *     responses:
 *       200: {description: Full refund acknowledged, content: {application/json: {schema: {type: object, properties: {number: {type: string}, status: {type: string, example: REFUNDED}}}}}}
 *       403: {description: Admin role required}
 *       405: {description: Provider requires a merchant-assisted refund}
 *       409: {description: Not refundable or refund awaiting reconciliation}
 *       422: {description: Invalid request, content: {application/json: {schema: {$ref: '#/components/schemas/ValidationError'}}}}
 *       502: {description: Gateway outcome unknown; the attempt stays REFUNDING until reconciliation}
 *       503: {description: Khalti is not configured}
 */
export const POST = route(async req=>{
  await requireUser(req,"ADMIN");
  const {number,transactionUuid,mobile}=parse(z.object({number:orderNumber,transactionUuid:z.string().regex(/^[0-9a-f]{20}$/),mobile:z.string().regex(/^9[678]\d{8}$/).optional()}),await json(req));
  return refundPayment(number,transactionUuid,mobile);
});
