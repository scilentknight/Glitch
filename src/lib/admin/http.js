import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth";

/** Every admin endpoint rechecks live privileges and disables shared caching. */
export const adminRoute = (handler) =>
  route(async (req, ctx) => {
    await requireUser(req, "ADMIN");
    const result = await handler(req, ctx);
    const response = result instanceof Response ? result : Response.json(result);
    response.headers.set("Cache-Control", "private, no-store");
    response.headers.set("Vary", "Cookie, Authorization");
    return response;
  });

export function attachment(bytes, type, filename) {
  return new Response(bytes, {
    headers: {
      "Content-Type": type,
      "Content-Disposition": `attachment; filename="${filename}"`,
      "X-Content-Type-Options": "nosniff",
    },
  });
}
