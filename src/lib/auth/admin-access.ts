import "server-only";
import { sha256, verifyPassword } from "@/lib/auth/crypto";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";

// ADMIN_ACCESS_CODE_HASH holds an Argon2id hash of the code, base64url-encoded
// so its "$" characters survive .env variable expansion. The code itself is
// never stored anywhere. Generate the value with `npm run admin:code`.
let warned = false;

export function adminAccessHash(): string | null {
  const raw = env("ADMIN_ACCESS_CODE_HASH");
  if (!raw) return null;
  const decoded = Buffer.from(raw, "base64url").toString("utf8");
  if (decoded.startsWith("$argon2id$")) return decoded;
  if (!warned) {
    logger.error("ADMIN_ACCESS_CODE_HASH is not a value produced by `npm run admin:code`; admin access is disabled");
    warned = true;
  }
  return null;
}

export const adminAccessConfigured = () => adminAccessHash() !== null;

// Stored on verified sessions. A different code produces a different key, so
// rotating the code sends every admin back to the code screen.
export function adminAccessKey(): string | null {
  const hash = adminAccessHash();
  return hash ? sha256(hash).slice(0, 32) : null;
}

export async function adminCodeMatches(code: string) {
  const hash = adminAccessHash();
  return hash !== null && (await verifyPassword(hash, code));
}
