import { route } from "@/lib/api";
import { login } from "@/lib/auth";

/**
 * @swagger
 * /api/v1/auth/login:
 *   post: {"tags":["Auth"],"summary":"Sign in by verified email or E.164 / Nepal phone","requestBody":{"required":true,"content":{"application/json":{"schema":{"type":"object","properties":{"identifier":{"type":"string","example":"ram@example.org"},"password":{"type":"string","format":"password","writeOnly":true,"minLength":1,"maxLength":16}},"required":["identifier","password"]}}}},"responses":{"200":{"description":"Sign in by verified email or E.164 / Nepal phone","content":{"application/json":{"schema":{"oneOf":[{"$ref":"#/components/schemas/SessionReply"},{"$ref":"#/components/schemas/VerificationChallenge"}]}}}},"401":{"description":"Invalid credentials or expired session"},"422":{"description":"Form policies or challenge failed","content":{"application/json":{"schema":{"$ref":"#/components/schemas/ValidationError"}}}},"429":{"description":"Too many attempts or resend cooldown"}}}
 */
export const POST = route(login);
