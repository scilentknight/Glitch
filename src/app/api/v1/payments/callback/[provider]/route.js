import { z } from "zod";
import { route, parse } from "@/lib/api";
import { env } from "@/lib/env";
import { callbackPayment } from "@/lib/orders-payments";
import { rateLimit, clientIp } from "@/lib/rateLimit";

/**
 * @swagger
 * /api/v1/payments/callback/{provider}:
 *   get:
 *     tags: [Payments]
 *     summary: Verify gateway return and redirect to the protected order receipt
 *     description: eSewa v2 validates the signed Base64 success envelope and official status lookup. Khalti uses stored pidx lookup and ConnectIPS uses signed validatetxn. Amount and attempt identity must match. A failure return is not proof of failure; repeat returns cannot debit stock again. Does not grant receipt access.
 *     parameters:
 *       - {in: path, name: provider, required: true, schema: {type: string, enum: [esewa, khalti, connectips]}}
 *       - {in: query, name: attempt, description: eSewa attempt identifier, schema: {type: string}}
 *       - {in: query, name: data, description: Signed eSewa Base64 envelope, schema: {type: string}}
 *       - {in: query, name: failed, description: eSewa failure return (still verified), schema: {type: string, enum: ['1']}}
 *       - {in: query, name: pidx, description: Khalti payment id, schema: {type: string}}
 *       - {in: query, name: purchase_order_id, description: Khalti merchant reference, schema: {type: string}}
 *       - {in: query, name: TXNID, description: ConnectIPS merchant reference, schema: {type: string}}
 *     responses:
 *       303: {description: Redirect to receipt or recovery view, headers: {Location: {schema: {type: string, example: /order/GL-3FAB41CDE178D0C8?payment=paid}}}}
 *       400: {description: Missing or malformed attempt identifier}
 *       404: {description: Unknown payment reference}
 *       422: {description: Invalid callback parameters, content: {application/json: {schema: {$ref: '#/components/schemas/ValidationError'}}}}
 */
export const GET = route(async(req,ctx)=>{
  const name=parse(z.enum(["esewa","khalti","connectips"]),(await ctx.params).provider);
  const query=parse(z.object({attempt:z.string().max(20).optional(),data:z.string().max(8192).optional(),failed:z.literal("1").optional(),pidx:z.string().max(191).optional(),purchase_order_id:z.string().max(20).optional(),TXNID:z.string().max(20).optional()}),Object.fromEntries(new URL(req.url).searchParams));
  await rateLimit(`callback:${clientIp(req)}`,120,60);
  const {number,result}=await callbackPayment(name.toUpperCase(),query);
  const target=new URL(`/order/${number}`,env.NEXT_PUBLIC_APP_URL);
  target.searchParams.set("payment",result);
  return new Response(null,{status:303,headers:{Location:target.href,"Cache-Control":"no-store","Referrer-Policy":"no-referrer"}});
});
