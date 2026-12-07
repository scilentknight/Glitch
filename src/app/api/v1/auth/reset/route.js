import { route } from "@/lib/api";
import { acceptOtp } from "@/lib/auth";

/**
 * @swagger
 * /api/v1/auth/reset:
 *   post: {"tags":["Auth"],"summary":"Consume a reset OTP, revoke old sessions and sign in","requestBody":{"required":true,"content":{"application/json":{"schema":{"type":"object","properties":{"email":{"type":"string","format":"email","example":"ram@example.org"},"code":{"type":"string","example":"018294"},"password":{"type":"string","format":"password","writeOnly":true,"minLength":8,"maxLength":16},"confirmPassword":{"type":"string","format":"password","writeOnly":true,"minLength":8,"maxLength":16}},"required":["email","code","password","confirmPassword"]}}}},"responses":{"200":{"description":"Consume a reset OTP, revoke old sessions and sign in","content":{"application/json":{"schema":{"$ref":"#/components/schemas/SessionReply"}}}},"422":{"description":"Form policies or challenge failed","content":{"application/json":{"schema":{"$ref":"#/components/schemas/ValidationError"}}}},"429":{"description":"Too many attempts or resend cooldown"}}}
 */
export const POST = route(req => acceptOtp(req, true));
