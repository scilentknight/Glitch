import { route } from "@/lib/api";
import { retry } from "@/lib/orders";

/**
 * @swagger
 * /api/v1/payments/retry:
 *   post:
 *     tags: [Payments]
 *     summary: Retry a failed payment or switch to another configured method
 *     description: Requires order ownership or its guest cookie. Indeterminate debits must be reconciled first. A pending Khalti checkout can resume its existing link; a paid order never starts another attempt.
 *     security: [{}, {bearerAuth: []}]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: {type: object, required: [number, provider], properties: {number: {type: string, example: GL-3FAB41CDE178D0C8}, provider: {$ref: '#/components/schemas/PaymentProvider'}}}
 *     responses:
 *       200: {description: Payment instructions, content: {application/json: {schema: {$ref: '#/components/schemas/CheckoutReceipt'}}}}
 *       404: {description: Unknown order or no access}
 *       409: {description: Unresolved debit or fulfillment conflict}
 *       422: {description: Invalid input, content: {application/json: {schema: {$ref: '#/components/schemas/ValidationError'}}}}
 *       502: {description: Gateway temporarily unavailable}
 *       503: {description: Selected payment method is not configured}
 */
export const POST = route(retry);
