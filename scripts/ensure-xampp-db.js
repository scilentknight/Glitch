/**
 * Ensures glitch_db exists on the local XAMPP MySQL (phpMyAdmin) instance.
 * Default: root @ 127.0.0.1:3306 with a blank password — no Docker.
 */
import { spawnSync } from "node:child_process";
import { access } from "node:fs/promises";
import path from "node:path";

const bin = process.argv[2] || "C:\\xampp\\mysql\\bin";
const mysql = path.join(bin, "mysql.exe");
const host = process.env.DB_HOST || "127.0.0.1";
const port = process.env.DB_PORT || "3306";
const user = process.env.DB_USERNAME || "root";
const password = process.env.DB_PASSWORD ?? "";
const database = process.env.DB_DATABASE || "glitch_db";

try {
  await access(mysql);
} catch {
  throw new Error(`XAMPP MySQL client not found at ${mysql}. Start XAMPP and install MySQL, or pass the bin path: npm run dev:database -- "D:\\\\xampp\\\\mysql\\\\bin"`);
}

const args = [`--host=${host}`, `--port=${port}`, `--user=${user}`];
if (password) args.push(`--password=${password}`);
else args.push("--password=");

const probe = spawnSync(mysql, [...args, "-e", "SELECT 1"], { encoding: "utf8" });
if (probe.status !== 0) {
  const detail = (probe.stderr || probe.stdout || "").trim() || "cannot connect";
  throw new Error(`Cannot reach XAMPP MySQL as ${user}@${host}:${port}. Start MySQL in the XAMPP Control Panel. (${detail})`);
}

const create = spawnSync(
  mysql,
  [...args, "-e", `CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;`],
  { encoding: "utf8" },
);
if (create.status !== 0) {
  throw new Error(`Could not create database ${database}: ${(create.stderr || create.stdout || "").trim()}`);
}

console.log(`XAMPP MySQL ready: ${user}@${host}:${port}/${database} (password ${password ? "set" : "blank"}).`);
console.log(`DATABASE_URL should be: mysql://${user}${password ? `:${encodeURIComponent(password)}` : ""}@${host}:${port}/${database}`);
