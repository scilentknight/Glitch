import { adminRoute, attachment } from "@/lib/admin/http";
import { idSchema } from "@/lib/admin/policies";
import { readAdmin } from "@/lib/admin/queries";
import { makeInvoice } from "@/lib/admin/invoice";
/**
 * @swagger
 * /api/v1/admin/orders/{id}/invoice:
 *   get:
 *     tags: [Admin]
 *     summary: Download a PDF invoice using the order's historical items and address
 *     security: [{bearerAuth: []}]
 *     parameters: [{$ref: '#/components/parameters/AdminId'}]
 *     responses:
 *       200: {description: Sales invoice,content: {application/pdf: {schema: {type: string,format: binary},example: '%PDF-1.3'}}}
 *       403: {description: Admin only}
 *       404: {description: Order not found}
 */
export const GET = adminRoute(async (_req, { params }) => {
  const order = await readAdmin("orders", idSchema.parse((await params).id));
  return attachment(
    await makeInvoice(order),
    "application/pdf",
    `${order.number.replace(/[^A-Z0-9-]/gi, "_")}.pdf`,
  );
});
