import spec from "../../../../docs/openapi.json";

export const dynamic = "force-static";

/** Machine-readable specification assembled from annotations at build time. */
export function GET() {
  return Response.json(spec, { headers: { "Cache-Control": "public, max-age=300" } });
}
