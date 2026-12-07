import { adminRoute } from "@/lib/admin/http";
import { ingestImage } from "@/lib/admin/upload";
/**
 * @swagger
 * /api/v1/admin/images:
 *   post:
 *     tags: [Admin]
 *     summary: Upload a still raster image (raw bytes, 8 MB maximum); return a local gallery URL
 *     security: [{bearerAuth: []}]
 *     requestBody: {required: true,content: {image/jpeg: {schema: {type: string,format: binary}},image/png: {schema: {type: string,format: binary}},image/webp: {schema: {type: string,format: binary}},image/avif: {schema: {type: string,format: binary}}}}
 *     responses:
 *       201: {description: Optimized image available,content: {application/json: {schema: {type: object,properties: {url: {type: string,example: /media/b1ce3aa3-77cd-4905-886b-30205570e614.webp}}}}}}
 *       413: {description: Image too large}
 *       415: {description: Unsupported image type}
 *       422: {description: Not a valid still raster image}
 */
export const POST = adminRoute(async (req) =>
  Response.json(await ingestImage(req), { status: 201 }),
);
