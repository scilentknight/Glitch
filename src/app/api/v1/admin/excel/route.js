import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { parse, HttpError } from "@/lib/api";
import { adminRoute, attachment } from "@/lib/admin/http";
import { binary } from "@/lib/admin/upload";
import { intake } from "@/lib/admin/excel";
import { makeTemplate, errorWorkbook, xlsxType } from "@/lib/admin/workbook";
import { idSchema } from "@/lib/admin/policies";
/**
 * @swagger
 * components:
 *   schemas:
 *     AdminImportReport:
 *       type: object
 *       properties:
 *         revision: {type: string,pattern: '^[a-f0-9]{64}$',description: Opaque preview revision for X-Preview-Revision}
 *         valid: {type: integer}
 *         rejected: {type: integer}
 *         imported: {type: integer}
 *         logId: {type: integer,nullable: true}
 *         rows:
 *           type: array
 *           items:
 *             type: object
 *             properties: {row: {type: integer},sku: {type: string},name: {type: string},price: {type: integer,description: Integer paisa},stock: {type: integer},errors: {type: array,items: {type: string}}}
 *       example: {revision: '1845d16453b904f2943183065044ddc4f96ff49334de185cfa5b1c867edec8a3',valid: 1,rejected: 0,imported: 0,logId: null,rows: [{row: 2,sku: GL-M,name: Field Shell,price: 480000,stock: 8,errors: []}]}
 * /api/v1/admin/excel:
 *   get:
 *     tags: [Admin]
 *     summary: Download a live catalog template or a committed import's rejection report
 *     security: [{bearerAuth: []}]
 *     parameters: [{in: query,name: reportId,schema: {type: integer},example: 4}]
 *     responses:
 *       200: {description: Excel workbook,content: {application/vnd.openxmlformats-officedocument.spreadsheetml.sheet: {schema: {type: string,format: binary}}}}
 *       404: {description: Import report not found}
 *   post:
 *     tags: [Admin]
 *     summary: Preview, export current errors or commit valid XLSX rows; existing SKUs are never overwritten
 *     security: [{bearerAuth: []}]
 *     parameters:
 *       - {in: query,name: mode,schema: {type: string,enum: [preview,report,commit],default: preview}}
 *       - {in: query,name: filename,schema: {type: string},example: fall-delivery.xlsx}
 *       - {in: header,name: X-Preview-Revision,schema: {type: string},description: Supply the revision from preview to reject changes before committing}
 *     requestBody: {required: true,content: {application/vnd.openxmlformats-officedocument.spreadsheetml.sheet: {schema: {type: string,format: binary}}}}
 *     responses:
 *       200: {description: Row validation or downloadable error workbook,content: {application/json: {schema: {$ref: '#/components/schemas/AdminImportReport'}},application/vnd.openxmlformats-officedocument.spreadsheetml.sheet: {schema: {type: string,format: binary}}}}
 *       409: {description: Preview revision no longer matches the catalog}
 *       413: {description: Exceeds 5 MB}
 *       422: {description: Malformed workbook}
 */
export const GET = adminRoute(async (req) => {
  const { reportId } = parse(
    z.object({ reportId: idSchema.optional() }).strict(),
    Object.fromEntries(new URL(req.url).searchParams),
  );
  if (reportId) {
    const log = await prisma.uploadLog.findUniqueOrThrow({
      where: { id: reportId },
      select: { details: true },
    });
    return attachment(
      await errorWorkbook(Array.isArray(log.details) ? log.details : []),
      xlsxType,
      `glitch-errors-${reportId}.xlsx`,
    );
  }
  const categories = await prisma.category.findMany({
    select: { slug: true },
    orderBy: { name: "asc" },
  });
  return attachment(
    await makeTemplate(categories.map((c) => c.slug)),
    xlsxType,
    "glitch-products.xlsx",
  );
});
export const POST = adminRoute(async (req) => {
  const { mode, filename } = parse(
    z
      .object({
        mode: z.enum(["preview", "report", "commit"]).default("preview"),
        filename: z.string().trim().min(1).max(191).default("products.xlsx"),
      })
      .strict(),
    Object.fromEntries(new URL(req.url).searchParams),
  );
  if (req.headers.get("content-type")?.split(";")[0] !== xlsxType)
    throw new HttpError(415, "Use an XLSX workbook.");
  const result = await intake(
    await binary(req, 5 * 1024 * 1024),
    filename,
    mode === "commit",
    req.headers.get("x-preview-revision"),
  );
  return mode === "report"
    ? attachment(await errorWorkbook(result.rows), xlsxType, "glitch-preview-errors.xlsx")
    : result;
});
