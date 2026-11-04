import "server-only";
import { appendFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { logger } from "@/lib/logger";
import { env } from "@/lib/env";

// Sandbox adapters record what they would have sent. The log lives on local
// disk; on read-only hosts it falls back to the application log.
export const sandboxDir = () => path.resolve(/*turbopackIgnore: true*/ env("SANDBOX_DIR") ?? ".data");

export async function sandboxRecord(channel: string, payload: Record<string, unknown>) {
  const line = JSON.stringify({ channel, at: new Date().toISOString(), ...payload }) + "\n";
  try {
    await mkdir(sandboxDir(), { recursive: true });
    await appendFile(path.join(sandboxDir(), "sandbox-mail.log"), line);
  } catch {
    logger.info("Sandbox delivery", { channel });
  }
}
