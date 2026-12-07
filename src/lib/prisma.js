import { PrismaClient } from "@prisma/client";
import { env } from "./env.js";

/** Reuse the pool across development hot reloads. */
export const prisma=globalThis.glitchPrisma ?? new PrismaClient({datasourceUrl:env.DATABASE_URL});
if(env.NODE_ENV!=="production")globalThis.glitchPrisma=prisma;
export default prisma;
