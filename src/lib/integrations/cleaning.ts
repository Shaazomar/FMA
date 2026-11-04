import "server-only";
import { hasEnv, requireEnv } from "@/lib/env";
import { logger } from "@/lib/logger";
import { fetchWithRetry } from "./http";
import { sandboxRecord } from "./sandbox";

export type CleaningPush = { taskId: string; title: string; property: string; room?: string | null; scheduledFor: Date };

export const cleaningLive = () => hasEnv("CLEANING_API_URL", "CLEANING_API_KEY");

// Generic adapter. A specific product such as LiteLog only needs a mapping
// here. Returns the provider's reference, if it gives one.
export async function pushCleaningTask(task: CleaningPush): Promise<string | null> {
  if (!cleaningLive()) {
    await sandboxRecord("cleaning", task);
    return null;
  }
  try {
    const response = await fetchWithRetry("cleaning", `${requireEnv("CLEANING_API_URL")}/tasks`, {
      method: "POST",
      headers: { Authorization: `Bearer ${requireEnv("CLEANING_API_KEY")}`, "Content-Type": "application/json" },
      body: JSON.stringify(task),
    });
    const { id } = (await response.json()) as { id?: string };
    return id ?? null;
  } catch (error) {
    logger.error("Cleaning push failed", { taskId: task.taskId, error });
    return null;
  }
}
