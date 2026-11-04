import "server-only";
import { logger } from "@/lib/logger";

export class ProviderError extends Error {
  constructor(
    public readonly provider: string,
    message: string,
    public readonly status?: number,
  ) {
    super(`${provider}: ${message}`);
    this.name = "ProviderError";
  }
}

const RETRYABLE = (status: number) => status === 429 || status >= 500;

// Network errors, 429 and 5xx are retried with exponential backoff. Other
// responses are final. Response bodies are not logged because they may hold
// personal data.
export async function fetchWithRetry(
  provider: string,
  url: string,
  init: RequestInit,
  { attempts = 3, baseDelayMs = 300 }: { attempts?: number; baseDelayMs?: number } = {},
): Promise<Response> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const response = await fetch(url, { ...init, signal: AbortSignal.timeout(10_000) });
      if (response.ok) return response;
      if (!RETRYABLE(response.status)) {
        logger.warn("Provider rejected request", { provider, status: response.status });
        throw new ProviderError(provider, `request rejected with status ${response.status}`, response.status);
      }
      lastError = new ProviderError(provider, `status ${response.status}`, response.status);
    } catch (error) {
      if (error instanceof ProviderError && error.status && !RETRYABLE(error.status)) throw error;
      lastError = error;
    }
    logger.warn("Provider request failed, retrying", { provider, attempt });
    if (attempt < attempts) await new Promise((r) => setTimeout(r, baseDelayMs * 2 ** (attempt - 1)));
  }
  throw lastError instanceof ProviderError ? lastError : new ProviderError(provider, "request failed after retries");
}
