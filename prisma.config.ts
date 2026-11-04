import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations", seed: "tsx prisma/seed.ts" },
  // Migrations need a direct connection: Prisma Migrate takes session-level
  // locks, which a transaction-mode pooler such as Neon's cannot hold. The app
  // itself uses DATABASE_URL (pooled) through src/lib/database/client.ts.
  datasource: {
    url: process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL ?? "postgresql://sams:sams@localhost:54329/sams",
  },
});
