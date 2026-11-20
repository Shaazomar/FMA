import { execSync, spawn } from "node:child_process";
import { hash } from "@node-rs/argon2";
import { rmSync } from "node:fs";
import path from "node:path";
import { startDatabase } from "../../scripts/dev-db";
import { E2E_ADMIN_CODE, E2E_DB_PORT, E2E_PORT, E2E_SANDBOX } from "./constants";

async function main() {
  const dir = path.resolve(".data/postgres-e2e");
  rmSync(dir, { recursive: true, force: true });
  rmSync(E2E_SANDBOX, { recursive: true, force: true });
  const pg = await startDatabase(dir, E2E_DB_PORT);
  const env = {
    ...process.env,
    DATABASE_URL: `postgresql://sams:sams@localhost:${E2E_DB_PORT}/sams`,
    DATABASE_URL_UNPOOLED: `postgresql://sams:sams@localhost:${E2E_DB_PORT}/sams`,
    APP_URL: `http://localhost:${E2E_PORT}`,
    APP_SECRET: "e2e-secret-e2e-secret-e2e-secret-e2e",
    CRON_SECRET: "e2e-cron-secret",
    SANDBOX_DIR: E2E_SANDBOX,
    ALLOW_SANDBOX: "true",
    ADMIN_ACCESS_CODE_HASH: Buffer.from(await hash(E2E_ADMIN_CODE, { algorithm: 2 })).toString("base64url"),
  };
  execSync("npx prisma migrate deploy", { env, stdio: "pipe" });
  execSync("npx tsx prisma/seed.ts", { env, stdio: "pipe" });
  const nextBin = path.resolve("node_modules/next/dist/bin/next");
  const server = spawn(process.execPath, [nextBin, "start", "-p", String(E2E_PORT)], { env: { ...env, NODE_ENV: "production" }, stdio: "inherit" });
  const stop = async () => {
    server.kill();
    await pg.stop();
    process.exit(0);
  };
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
}

void main();
