import { route } from "@/lib/api";
import { checkout, history } from "@/lib/orders";

/**
 * @swagger
 * components:
 *   schemas:
 *     PaymentProvider:
 *       type: string
 *       enum: [COD, ESEWA, KHALTI, CONNECTIPS]
 *     GatewayAction:
 *       type: object
 *       required: [type]
 *       properties:
 *         type: {type: string, enum: [complete, form, redirect]}
 *         url: {type: string, format: uri}
 *         fields: {type: object, additionalProperties: {type: string}}
 *     CheckoutReceipt:
 *       type: object
 *       properties:
 *         number: {type: string, example: GL-3FAB41CDE178D0C8}
 *         status: {type: string, example: CONFIRMED}
 *         action: {$ref: '#/components/schemas/GatewayAction'}
 *     DeliveryLocation:
 *       type: object
 *       required: [provinceId, districtId, municipalityId, ward, street]
 *       properties:
 *         provinceId: {type: integer, example: 1}
 *         districtId: {type: integer, example: 1}
 *         municipalityId: {type: integer, example: 1}
 *         ward: {type: integer, example: 2}
 *         street: {type: string, example: Market Road}
 *         landmark: {type: string, example: Near the post office}
 *     CheckoutContact:
 *       type: object
 *       required: [fullName, countryCode, number, email]
 *       properties:
 *         fullName: {type: string, example: Ram Thapa}
 *         countryCode: {type: string, example: '+977'}
 *         number: {type: string, example: '9812345678'}
 *         email: {type: string, format: email, example: ram@example.com}
 *     Checkout:
 *       type: object
 *       required: [checkoutKey, contact, address, items, shippingMethod, provider]
 *       properties:
 *         checkoutKey: {type: string, format: uuid, description: Generate a fresh random UUID per basket submission. Keep it private and reuse the exact request on transport retries.}
 *         contact: {$ref: '#/components/schemas/CheckoutContact'}
 *         address: {$ref: '#/components/schemas/DeliveryLocation'}
 *         items: {type: array, minItems: 1, items: {type: object, required: [variantId, quantity], properties: {variantId: {type: integer, example: 1}, quantity: {type: integer, minimum: 1, maximum: 99, example: 1}}}}
 *         shippingMethod: {type: string, enum: [STANDARD, EXPRESS]}
 *         provider: {$ref: '#/components/schemas/PaymentProvider'}
 *         promoCode: {type: string, example: FIELD10}
 *     CustomerOrder:
 *       type: object
 *       properties:
 *         number: {type: string}
 *         email: {type: string, format: email}
 *         status: {type: string}
 *         createdAt: {type: string, format: date-time}
 *         addressSnapshot:
 *           allOf:
 *             - {$ref: '#/components/schemas/DeliveryLocation'}
 *             - {type: object, properties: {fullName: {type: string}, phone: {type: string}, province: {type: string}, district: {type: string}, municipality: {type: string}}}
 *         subtotal: {type: integer, description: Merchandise in paisa}
 *         discount: {type: integer}
 *         shipping: {type: integer}
 *         shippingMethod: {type: string}
 *         total: {type: integer}
 *         items: {type: array, items: {type: object, properties: {variantId: {type: integer}, name: {type: string}, sku: {type: string}, color: {type: string}, size: {type: string}, quantity: {type: integer}, price: {type: integer}}}}
 *         payments: {type: array, items: {type: object, properties: {provider: {$ref: '#/components/schemas/PaymentProvider'}, status: {type: string}, createdAt: {type: string, format: date-time}}}}
 *         events: {type: array, items: {type: object, properties: {status: {type: string}, note: {type: string}, createdAt: {type: string, format: date-time}}}}
 *     OwnedOrder:
 *       type: object
 *       properties:
 *         order: {$ref: '#/components/schemas/CustomerOrder'}
 * /api/v1/orders:
 *   get:
 *     tags: [Orders]
 *     summary: Paginated signed-in order history with tracking events
 *     security: [{bearerAuth: []}]
 *     parameters: [{in: query, name: page, schema: {type: integer, minimum: 1, default: 1}}]
 *     responses:
 *       200: {description: Newest orders first, content: {application/json: {schema: {type: object, properties: {orders: {type: array, items: {$ref: '#/components/schemas/CustomerOrder'}}, total: {type: integer}, page: {type: integer}, pageSize: {type: integer}}}}}}
 *       401: {description: Login required}
 *   post:
 *     tags: [Orders]
 *     summary: Place an order as guest or customer, with server-side prices and stock checks
 *     description: Prices and delivery details are immutable snapshots. A checkout replay resumes the committed order, never a new charge. An exact guest replay recovers a lost cookie. COD confirms the order and debits stock once while the payment remains DUE until collection.
 *     security: [{}, {bearerAuth: []}]
 *     requestBody: {required: true, content: {application/json: {schema: {$ref: '#/components/schemas/Checkout'}}}}
 *     responses:
 *       201: {description: Order created. Guests receive an httpOnly order capability cookie., content: {application/json: {schema: {$ref: '#/components/schemas/CheckoutReceipt'}}}}
 *       200: {description: Existing checkout resumed, content: {application/json: {schema: {$ref: '#/components/schemas/CheckoutReceipt'}}}}
 *       404: {description: Existing checkout belongs to another customer}
 *       409: {description: Inventory or checkout conflict}
 *       422: {description: Invalid checkout, content: {application/json: {schema: {$ref: '#/components/schemas/ValidationError'}}}}
 *       503: {description: Payment method is not configured}
 */
export const POST = route(checkout);
export const GET = route(history);
