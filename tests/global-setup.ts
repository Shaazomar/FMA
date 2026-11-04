import { execSync } from "node:child_process";
import { rmSync } from "node:fs";
import path from "node:path";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { seedPermissions } from "../prisma/permissions";
import { startDatabase } from "../scripts/dev-db";
import { TEST_DATABASE_URL, TEST_PORT } from "./constants";

// Uses an isolated database, never the development one. CI points
// TEST_DATABASE_URL at a Postgres service instead of the embedded server.
export default async function setup() {
  const external = process.env.TEST_DATABASE_URL;
  let stop: (() => Promise<void>) | undefined;
  if (!external) {
    const dir = path.resolve(".data/postgres-test");
    rmSync(dir, { recursive: true, force: true });
    const pg = await startDatabase(dir, TEST_PORT);
    stop = () => pg.stop();
  }
  const url = external ?? TEST_DATABASE_URL;
  const host = new URL(url).hostname;
  if (!["localhost", "127.0.0.1"].includes(host)) throw new Error(`Refusing to run tests against non-local database host ${host}`);
  execSync("npx prisma migrate deploy", { env: { ...process.env, DATABASE_URL: url, DATABASE_URL_UNPOOLED: url }, stdio: "pipe" });
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  await seedPermissions(prisma);
  await prisma.$disconnect();
  return async () => {
    await stop?.();
  };
}
