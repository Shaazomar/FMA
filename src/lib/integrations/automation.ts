import "server-only";
import { hmacHex } from "@/lib/auth/crypto";
import { env, hasEnv, requireEnv } from "@/lib/env";
import { logger } from "@/lib/logger";
import { fetchWithRetry } from "./http";
import { sandboxRecord } from "./sandbox";

export const automationLive = () => hasEnv("AUTOMATION_WEBHOOK_URL", "AUTOMATION_WEBHOOK_SECRET");

// Outbound events for Zapier or Make. The core workflow must never fail
// because an automation endpoint is down, so errors are logged, not thrown.
export async function emitEvent(type: string, data: Record<string, unknown>) {
  const body = JSON.stringify({ type, occurredAt: new Date().toISOString(), data });
  if (!automationLive()) return sandboxRecord("automation", { type, data });
  try {
    await fetchWithRetry("automation", requireEnv("AUTOMATION_WEBHOOK_URL"), {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Signature": hmacHex(env("AUTOMATION_WEBHOOK_SECRET")!, body) },
      body,
    });
  } catch (error) {
    logger.error("Automation event failed", { type, error });
  }
}
