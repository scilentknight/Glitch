// Run a second, project-local MariaDB process. No service is installed and the
// XAMPP data directory, root account and default port are never used.
import { spawn, spawnSync } from "node:child_process";
import { access, mkdir, writeFile, rm } from "node:fs/promises";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { once } from "node:events";

const bin = process.argv[2] || "C:\\xampp\\mysql\\bin";
const root = path.resolve(".local");
const dir = path.join(root, "mysql");
const init = path.join(root, "bootstrap.sql");
const options = ["--no-defaults", `--datadir=${dir}`, `--basedir=${path.dirname(bin)}`, "--bind-address=127.0.0.1", "--port=3309", "--console"];
await mkdir(root, { recursive: true });
let provision = false;
try { await access(path.join(dir, "mysql", "user.frm")); } catch { provision = true; }
if (provision) {
  const db = new URL(process.env.DATABASE_URL);
  if (db.host !== "127.0.0.1:3309" || db.username !== "glitch" || db.pathname !== "/glitch_db" || !/^[a-zA-Z0-9_-]{12,128}$/.test(db.password)) throw new Error("Use the local configuration from env:init.");
  const setup = spawnSync(path.join(bin, "mysql_install_db.exe"), [`--datadir=${dir}`, "--port=3309"], { stdio: "inherit" });
  if (setup.status !== 0) throw new Error("Isolated MariaDB initialization failed.");
  const locked = randomBytes(32).toString("hex");
  await writeFile(init, `ALTER USER 'root'@'localhost' IDENTIFIED BY '${locked}';\nCREATE DATABASE glitch_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;\nCREATE USER 'glitch'@'localhost' IDENTIFIED BY '${db.password}';\nGRANT ALL ON glitch_db.* TO 'glitch'@'localhost';\n`, { mode: 0o600, flag: "wx" });
}
try { await access(init); options.push(`--init-file=${init}`); } catch { /* Already initialized. */ }
const server = spawn(path.join(bin, "mysqld.exe"), options, { stdio: ["ignore", "pipe", "pipe"] });
for (const stream of [server.stdout, server.stderr]) stream.on("data", data => {
  const line = data.toString();
  // Do not echo SQL, including on startup errors.
  if (/ready for connections/i.test(line)) {
    rm(init, { force: true }).catch(() => {});
    console.log("GLITCH development database ready on 127.0.0.1:3309.");
  } else if (/\bERROR\b/.test(line)) console.error("MariaDB reported a startup error.");
});
for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => server.kill());
const [exit] = await once(server, "exit");
process.exitCode = exit ?? 1;
