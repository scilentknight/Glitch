import { getCart,writeCart } from "@/lib/cart";
import { requireUser } from "@/lib/auth";
import { json,route } from "@/lib/api";

/**
 * @swagger
 * components:
 *   schemas:
 *     CartEdit:
 *       type: object
 *       required: [variantId, quantity]
 *       properties:
 *         variantId: {type: integer, minimum: 1, example: 1}
 *         quantity: {type: integer, minimum: 0, maximum: 99, example: 2}
 *     CartResponse:
 *       type: object
 *       properties:
 *         items:
 *           type: array
 *           items:
 *             allOf:
 *               - {$ref: '#/components/schemas/CartEdit'}
 *               - type: object
 *                 properties:
 *                   productName: {type: string, example: Field Shell}
 *                   slug: {type: string}
 *                   sku: {type: string}
 *                   image: {type: string}
 *                   size: {type: string}
 *                   color: {type: string}
 *                   price: {type: integer, description: Unit price in paisa}
 *                   stock: {type: integer}
 * /api/v1/cart:
 *   get:
 *     tags: [Cart]
 *     summary: Read the signed-in customer's bag with current inventory
 *     security: [{bearerAuth: []}]
 *     responses:
 *       200: {description: Cart, content: {application/json: {schema: {$ref: '#/components/schemas/CartResponse'}}}}
 *       401: {description: Sign in required}
 *   post:
 *     tags: [Cart]
 *     summary: Merge a guest bag idempotently (higher quantity wins)
 *     security: [{bearerAuth: []}]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [items]
 *             properties:
 *               items: {type: array, maxItems: 100, items: {$ref: '#/components/schemas/CartEdit'}}
 *     responses:
 *       200: {description: Merged cart, content: {application/json: {schema: {$ref: '#/components/schemas/CartResponse'}}}}
 *       401: {description: Sign in required}
 *       422: {description: Invalid lines, content: {application/json: {schema: {$ref: '#/components/schemas/ValidationError'}}}}
 *   patch:
 *     tags: [Cart]
 *     summary: Set a line quantity (zero removes it)
 *     security: [{bearerAuth: []}]
 *     requestBody:
 *       required: true
 *       content: {application/json: {schema: {$ref: '#/components/schemas/CartEdit'}}}
 *     responses:
 *       200: {description: Updated bag, content: {application/json: {schema: {$ref: '#/components/schemas/CartResponse'}}}}
 *       401: {description: Sign in required}
 *       409: {description: Insufficient inventory or cart capacity}
 *       422: {description: Invalid quantity, content: {application/json: {schema: {$ref: '#/components/schemas/ValidationError'}}}}
 */
export const GET = route(async req => Response.json({items:await getCart((await requireUser(req)).id)}));
export const POST = route(async req => Response.json({items:await writeCart((await requireUser(req)).id,await json(req),"merge")}));
export const PATCH = route(async req => Response.json({items:await writeCart((await requireUser(req)).id,await json(req),"edit")}));
