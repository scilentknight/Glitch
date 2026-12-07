import { route } from "@/lib/api";
import { refresh } from "@/lib/auth";

/**
 * @swagger
 * /api/v1/auth/refresh:
 *   post: {"tags":["Auth"],"summary":"Rotate the httpOnly refresh cookie and issue a new access cookie","security":[{"refreshCookie":[]}],"responses":{"200":{"description":"Rotate the httpOnly refresh cookie and issue a new access cookie","content":{"application/json":{"schema":{"$ref":"#/components/schemas/SessionReply"}}}},"401":{"description":"Invalid credentials or expired session"}}}
 */
export const POST = route(refresh);
