import "server-only";
import { db, type Tx } from "@/lib/database/client";
import type { Actor } from "@/lib/permissions/actor";
import type { Prisma } from "@/generated/prisma/client";

type Entry = {
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Prisma.InputJsonValue;
};

// Pass a transaction client so the audit row commits with the change it records.
export async function audit(actor: Actor | "system", entry: Entry, client: Tx | typeof db = db) {
  await client.auditLog.create({
    data: {
      actorId: actor === "system" ? null : actor.userId,
      actorLabel: actor === "system" ? "System" : actor.email,
      ...entry,
    },
  });
}
