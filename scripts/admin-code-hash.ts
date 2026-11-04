// Prints the ADMIN_ACCESS_CODE_HASH value for an Admin Access Code you choose.
// The code is read without echoing and is never written anywhere.
//   npm run admin:code            (prompts)
//   printf '%s' "$CODE" | npm run -s admin:code
import { hash } from "@node-rs/argon2";
import { readSecret } from "./prompt";

async function main() {
  const code = await readSecret("Admin access code (input hidden): ");
  if (code.length < 12) throw new Error("Use at least 12 characters for the admin access code.");
  const digest = await hash(code, { algorithm: 2, memoryCost: 19_456, timeCost: 2, parallelism: 1 });
  console.log(`ADMIN_ACCESS_CODE_HASH=${Buffer.from(digest).toString("base64url")}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
