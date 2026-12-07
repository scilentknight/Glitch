import { route } from "@/lib/api";
import { acceptOtp } from "@/lib/auth";

/**
 * @swagger
 * /api/v1/auth/verify:
 *   post: {"tags":["Auth"],"summary":"Consume a verification OTP and begin a session","requestBody":{"required":true,"content":{"application/json":{"schema":{"type":"object","properties":{"email":{"type":"string","format":"email","example":"ram@example.org"},"code":{"type":"string","example":"018294"}},"required":["email","code"]}}}},"responses":{"200":{"description":"Consume a verification OTP and begin a session","content":{"application/json":{"schema":{"$ref":"#/components/schemas/SessionReply"}}}},"422":{"description":"Form policies or challenge failed","content":{"application/json":{"schema":{"$ref":"#/components/schemas/ValidationError"}}}},"429":{"description":"Too many attempts or resend cooldown"}}}
 */
export const POST = route(req => acceptOtp(req));
