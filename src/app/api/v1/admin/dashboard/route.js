import { adminRoute } from "@/lib/admin/http";
import { dashboard } from "@/lib/admin/queries";
/**
 * @swagger
 * /api/v1/admin/dashboard:
 *   get:
 *     tags: [Admin]
 *     summary: Daily booked sales and revenue in integer paisa by Nepal-local order date
 *     security: [{bearerAuth: []}]
 *     parameters:
 *       - {in: query,name: from,schema: {type: string,format: date},example: '2026-01-01'}
 *       - {in: query,name: to,schema: {type: string,format: date},example: '2026-01-31'}
 *     responses:
 *       200: {description: Inclusive date range; zeros for empty days,content: {application/json: {schema: {type: object,properties: {orders: {type: integer},sales: {type: integer},revenue: {type: integer},units: {type: integer},lowStock: {type: integer},rows: {type: array,items: {type: object,properties: {day: {type: string,format: date},orders: {type: integer},sales: {type: integer},revenue: {type: integer}}}}}},example: {orders: 1,sales: 1,revenue: 420000,units: 2,lowStock: 3,rows: [{day: '2026-01-01',orders: 1,sales: 1,revenue: 420000}]}}}}
 *       422: {description: Invalid dates or range over 366 days}
 */
export const GET = adminRoute((req) =>
  dashboard(Object.fromEntries(new URL(req.url).searchParams)),
);
