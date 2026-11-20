// `npm run dev`: one command for local work. Makes sure the local PostgreSQL is
// running, migrated and seeded, then starts Next.js. A database on another host
// is never started, migrated or seeded.
import "dotenv/config";
import { execSync, spawn } from "node:child_process";
import { connect } from "node:net";
import path from "node:path";
import { startDatabase } from "./dev-db";

const LOCAL_HOSTS = ["localhost", "127.0.0.1"];

function isListening(port: number) {
  return new Promise<boolean>((resolve) => {
    const socket = connect(port, "localhost");
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("error", () => resolve(false));
  });
}

// Returns the server only if this process started it, so a database someone else
// is running keeps running after this command exits.
async function prepareDatabase() {
  const url = new URL(process.env.DATABASE_URL!);
  if (!LOCAL_HOSTS.includes(url.hostname)) {
    console.log(`Database: ${url.hostname} (remote, from DATABASE_URL). No local database is started, migrated or seeded.`);
    return null;
  }
  console.log(`Database: local, port ${url.port || 5432}.`);
  const port = Number(url.port || 5432);
  const started = (await isListening(port)) ? null : await startDatabase(path.resolve(".data/postgres"), port);
  // Prisma's CLI prefers DATABASE_URL_UNPOOLED. Pin it to the local database so
  // a Neon value elsewhere in the environment can never be migrated or seeded.
  const env = { ...process.env, DATABASE_URL_UNPOOLED: process.env.DATABASE_URL };
  try {
    execSync("npx prisma migrate deploy", { stdio: "inherit", env });
    execSync("npx tsx prisma/seed.ts", { stdio: "inherit", env });
  } catch (error) {
    await started?.stop();
    throw error;
  }
  return started;
}

async function main() {
  if (!process.env.DATABASE_URL) {
    console.error("DATABASE_URL is not set. Copy .env.example to .env first.");
    process.exit(1);
  }
  const database = await prepareDatabase();
  const nextBin = path.resolve("node_modules/next/dist/bin/next");
  const next = spawn(process.execPath, [nextBin, "dev", ...process.argv.slice(2)], { stdio: "inherit" });
  next.once("exit", (code) => {
    void Promise.resolve(database?.stop()).finally(() => process.exit(code ?? 0));
  });
  for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => next.kill(signal));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
