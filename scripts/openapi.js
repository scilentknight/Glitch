import { glob, mkdir, readFile, writeFile } from "node:fs/promises";
import swaggerJsdoc from "swagger-jsdoc";

const errorSchema = {
  type: "object",
  required: ["message", "errors", "summary"],
  properties: {
    message: { type: "string" },
    errors: { type: "object", additionalProperties: { type: "array", items: { type: "string" } } },
    summary: { type: "array", items: { type: "string" } },
  },
  example: {
    message: "Please check the highlighted fields.",
    errors: { municipalityId: ["Selected municipality does not belong to the selected district"] },
    summary: ["Selected municipality does not belong to the selected district"],
  },
};

const definition = {
  openapi: "3.0.3",
  info: {
    title: "GLITCH Commerce API",
    version: "1.0.0",
    description: "Nepal storefront and merchant operations. Prices are integer NPR paisa unless specified. Sign in here to test protected operations with same-origin httpOnly cookies. Mutations validate the browser origin.",
  },
  servers: [{ url: "/", description: "This installation" }],
  tags: ["Auth", "Address", "Products", "Cart", "Account", "Orders", "Payments", "Drops", "Admin"].map(name => ({ name })),
  components: {
    securitySchemes: {
      bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" },
      cookieAuth: { type: "apiKey", in: "cookie", name: "glitch_access" },
    },
    schemas: { ValidationError: errorSchema },
  },
};
const pattern = "src/app/api/v1/**/route.js";
const spec = swaggerJsdoc({ definition, apis: [pattern], failOnErrors: true });

// Prevent a new Route Handler from silently disappearing from the API reference.
let operations = 0;
for await (const filename of glob(pattern)) {
  const path = filename.replaceAll("\\", "/").replace(/^src\/app/, "").replace(/\/route\.js$/, "").replace(/\[([^\]]+)\]/g, "{$1}");
  const source = await readFile(filename, "utf8");
  for (const [, method] of source.matchAll(/export\s+(?:const|(?:async\s+)?function)\s+(GET|PATCH|POST|DELETE|PUT)\b/g)) {
    const operation = spec.paths[path]?.[method.toLowerCase()];
    if (!operation?.responses) throw new Error(`Missing @swagger operation for ${method} ${path}`);
    if (operation.security?.some(option => "bearerAuth" in option) && !operation.security.some(option => "cookieAuth" in option)) {
      operation.security.push({ cookieAuth: [] });
    }
    for (const [status, response] of Object.entries(operation.responses)) {
      if (Number(status) >= 400 && !response.content && !response.$ref) {
        response.content = { "application/json": { schema: { $ref: "#/components/schemas/ValidationError" } } };
      }
    }
    operations++;
  }
}
for (const [, ref] of JSON.stringify(spec).matchAll(/"\$ref":"#\/([^"]+)"/g)) {
  if (!ref.split("/").reduce((o, key) => o?.[key], spec)) throw new Error(`Unresolved OpenAPI reference: #/${ref}`);
}
await mkdir("docs", { recursive: true });
await writeFile("docs/openapi.json", JSON.stringify(spec, null, 2) + "\n");
console.log(`OpenAPI: ${operations} documented operations on ${Object.keys(spec.paths).length} paths.`);
