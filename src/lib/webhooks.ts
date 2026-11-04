import "server-only";
import { db } from "@/lib/database/client";
import type { WebhookStatus } from "@/generated/prisma/enums";

// Returns false for an event that was already handled. Failed events may be
// retried by the provider, so they are allowed through again.
export async function beginWebhook(provider: string, eventId: string, type: string) {
  const { count } = await db.webhookEvent.createMany({ data: [{ provider, eventId, type }], skipDuplicates: true });
  if (count === 1) return true;
  const { count: retried } = await db.webhookEvent.updateMany({
    where: { provider, eventId, status: { in: ["FAILED", "RECEIVED"] } },
    data: { attempts: { increment: 1 }, status: "RECEIVED", error: null },
  });
  return retried === 1;
}

export async function finishWebhook(provider: string, eventId: string, status: WebhookStatus, error?: string) {
  await db.webhookEvent.update({
    where: { provider_eventId: { provider, eventId } },
    data: { status, error: error?.slice(0, 500), processedAt: new Date() },
  });
  await db.integrationConfiguration.upsert({
    where: { provider },
    create: { provider, lastEventAt: new Date(), lastError: error?.slice(0, 500) },
    update: { lastEventAt: new Date(), lastError: error?.slice(0, 500) ?? null },
  });
}
