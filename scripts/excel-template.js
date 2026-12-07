import { mkdir, writeFile } from "node:fs/promises";
import { makeTemplate } from "../src/lib/admin/workbook.js";

const directory = new URL("../public/templates/", import.meta.url);
await mkdir(directory, { recursive: true });
await writeFile(
  new URL("glitch-products.xlsx", directory),
  await makeTemplate(["outerwear", "tees", "bottoms", "layers"]),
);
console.info(
  "Generated public/templates/glitch-products.xlsx. The admin download includes live category slugs.",
);
