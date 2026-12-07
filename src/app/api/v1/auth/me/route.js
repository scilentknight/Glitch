import { route } from "@/lib/api";
import { me } from "@/lib/auth";

/**
 * @swagger
 * /api/v1/auth/me:
 *   get: {"tags":["Auth"],"summary":"Read the current account, or null for a guest","responses":{"200":{"description":"Read the current account, or null for a guest","content":{"application/json":{"schema":{"type":"object","properties":{"user":{"type":"object","nullable":true,"allOf":[{"$ref":"#/components/schemas/PublicAccount"}]}},"required":["user"]}}}}}}
 */
export const GET = route(me);
