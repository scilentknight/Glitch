import { route } from "@/lib/api";
import { resend } from "@/lib/auth";

/**
 * @swagger
 * /api/v1/auth/resend:
 *   post: {"tags":["Auth"],"summary":"Resend a code after the server cooldown","requestBody":{"required":true,"content":{"application/json":{"schema":{"type":"object","properties":{"email":{"type":"string","format":"email","example":"ram@example.org"},"purpose":{"type":"string","enum":["VERIFY","RESET"],"default":"VERIFY"}},"required":["email"]}}}},"responses":{"200":{"description":"Resend a code after the server cooldown","content":{"application/json":{"schema":{"type":"object","properties":{"message":{"type":"string","example":"If this account is eligible, a code has been emailed."},"expiresIn":{"type":"integer","example":300},"resendSeconds":{"type":"integer","example":30}},"required":["message","expiresIn","resendSeconds"]}}}},"422":{"description":"Form policies or challenge failed","content":{"application/json":{"schema":{"$ref":"#/components/schemas/ValidationError"}}}},"429":{"description":"Too many attempts or resend cooldown"}}}
 */
export const POST = route(req => resend(req));
