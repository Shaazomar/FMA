import { logger } from "@/lib/logger";

// Unhandled server errors reach the platform log as structured JSON. Forward
// that log to an alerting service; see docs/DEPLOYMENT.md.
export function onRequestError(error: unknown, request: { path?: string; method?: string }) {
  logger.error("Unhandled request error", { error, path: request.path, method: request.method });
}
