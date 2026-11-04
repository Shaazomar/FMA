import "server-only";

// All secrets are read here, on the server. Nothing in this file may be
// imported by a client component ("server-only" makes that a build error).
export function env(name: string): string | undefined {
  const value = process.env[name];
  return value && value.trim() !== "" ? value : undefined;
}

export function requireEnv(name: string): string {
  const value = env(name);
  if (!value) throw new Error(`Missing required environment variable ${name}`);
  return value;
}

export function hasEnv(...names: string[]): boolean {
  return names.every((name) => env(name) !== undefined);
}

export const appUrl = () => (env("APP_URL") ?? "http://localhost:3000").replace(/\/$/, "");

export const appSecret = () => requireEnv("APP_SECRET");

// Simulated money and signatures must never run in production by accident, for
// example after a missing key. Staging opts in explicitly.
export const sandboxAllowed = () => process.env.NODE_ENV !== "production" || env("ALLOW_SANDBOX") === "true";
