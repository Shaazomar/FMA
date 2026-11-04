import type { NextRequest } from "next/server";
import { z } from "zod";
import { hmacHex, safeEqual } from "@/lib/auth/crypto";
import { db } from "@/lib/database/client";
import { env } from "@/lib/env";
import { WebhookSignatureError } from "@/lib/integrations/payments";
import { webhookRoute } from "@/lib/webhook-route";
import { beginWebhook, finishWebhook } from "@/lib/webhooks";
import { CleaningStatus } from "@/generated/prisma/enums";

const event = z.object({ eventId: z.string().max(100), externalRef: z.string().max(100), status: z.enum(CleaningStatus) });

async function handle(raw: string, headers: Headers) {
  const secret = env("CLEANING_WEBHOOK_SECRET");
  if (!secret || !safeEqual(headers.get("x-signature") ?? "", hmacHex(secret, raw))) throw new WebhookSignatureError("Invalid signature");
  const body = event.parse(JSON.parse(raw));
  if (!(await beginWebhook("cleaning", body.eventId, body.status))) return;
  const { count } = await db.cleaningTask.updateMany({
    where: { externalRef: body.externalRef, status: { not: "COMPLETED" } },
    data: { status: body.status, ...(body.status === "COMPLETED" ? { completedAt: new Date() } : {}) },
  });
  await finishWebhook("cleaning", body.eventId, count ? "PROCESSED" : "IGNORED");
}

export const POST = (request: NextRequest) => webhookRoute(request, handle);
