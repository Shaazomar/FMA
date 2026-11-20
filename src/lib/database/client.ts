import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

function createClient() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  return new PrismaClient({
    adapter: new PrismaPg({
      // node-postgres already enforces sslmode=require as full certificate
      // verification and warns about it; saying so explicitly keeps logs clean.
      connectionString: url.replace(/sslmode=require\b/, "sslmode=verify-full"),
      // node-postgres ignores channel_binding in the URL, so honour it here.
      enableChannelBinding: /channel_binding=require/.test(url),
      // Each serverless instance has its own pool; Neon's pooler multiplexes them.
      max: process.env.VERCEL ? 5 : 10,
    }),
  });
}

function getClient() {
  if (!globalForPrisma.prisma) globalForPrisma.prisma = createClient();
  return globalForPrisma.prisma;
}

// Lazy proxy prevents Next.js build-time route collection from crashing when
// DATABASE_URL is not yet set in the build environment.
export const db: PrismaClient = new Proxy({} as PrismaClient, {
  get(_target, prop, receiver) {
    const client = getClient();
    const value = Reflect.get(client, prop, receiver);
    return typeof value === "function" ? value.bind(client) : value;
  },
});

export type Tx = Parameters<Parameters<PrismaClient["$transaction"]>[0]>[0];
