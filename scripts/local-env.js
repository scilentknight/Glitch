import { randomBytes } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { createInterface } from "node:readline/promises";

const key = () => randomBytes(32).toString("hex");
const prompt = createInterface({ input: process.stdin, output: process.stdout });
try {
  const password =
    process.env.SEED_ADMIN_PASSWORD ||
    (await prompt.question("Initial admin password (8–16 characters): "));
  if (!/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^a-zA-Z0-9\s]).{8,16}$/.test(password)) {
    throw new Error("Initial password does not meet the registration policy");
  }
  let template = await readFile(new URL("../.env.example", import.meta.url), "utf8");
  const values = {
    JWT_ACCESS_SECRET: key(),
    JWT_REFRESH_SECRET: key(),
    SEED_ADMIN_PASSWORD: password,
  };
  for (const [name, value] of Object.entries(values)) {
    template = template.replace(`${name}=""`, () => `${name}=${JSON.stringify(value)}`);
  }
  // Keep XAMPP defaults from .env.example (root / blank / glitch_db on 3306).
  await writeFile(new URL("../.env", import.meta.url), template, { flag: "wx", mode: 0o600 });
  console.log("Created private .env for XAMPP MySQL (root@127.0.0.1:3306/glitch_db).");
} finally {
  prompt.close();
}
