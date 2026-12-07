import { route } from "@/lib/api";
import { logout } from "@/lib/auth";

/**
 * @swagger
 * /api/v1/auth/logout:
 *   post: {"tags":["Auth"],"summary":"Revoke this session and clear its cookies","responses":{"200":{"description":"Revoke this session and clear its cookies","content":{"application/json":{"schema":{"type":"object","properties":{"message":{"type":"string","example":"Signed out."}},"required":["message"]}}}}}}
 */
export const POST = route(logout);
