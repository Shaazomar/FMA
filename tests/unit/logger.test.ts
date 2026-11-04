import { afterEach, describe, expect, it, vi } from "vitest";
import { logger, maskSecrets } from "@/lib/logger";

// Built at runtime so the source itself never looks like a credential to the secret scanner.
const FAKE_PASSWORD = ["npg", "FAKEFAKEfake12"].join("_");
const URL = `postgresql://neondb_owner:${FAKE_PASSWORD}@ep-x-pooler.c-2.ap-southeast-1.aws.neon.tech/neondb?sslmode=require`;

describe("secret masking in logs", () => {
  afterEach(() => vi.restoreAllMocks());

  it("masks the password in connection strings and Neon tokens", () => {
    const masked = maskSecrets(`connect failed: ${URL}`);
    expect(masked).not.toContain("FAKEFAKE");
    expect(masked).toContain("postgresql://neondb_owner:***@ep-x-pooler");
    expect(maskSecrets(`token ${["npg", "abcDEF123456"].join("_")} seen`)).toBe("token npg_*** seen");
  });

  it("masks secrets in messages, nested values and error stacks", () => {
    const lines: string[] = [];
    vi.spyOn(console, "error").mockImplementation((line: string) => void lines.push(line));
    const error = new Error(`could not reach ${URL}`);
    logger.error(`failed on ${URL}`, { error, nested: { detail: [URL] } });
    expect(lines).toHaveLength(1);
    expect(lines[0]).not.toContain("FAKEFAKE");
    expect(lines[0]).toContain("***@");
  });

  it("leaves ordinary text alone", () => {
    expect(maskSecrets("postgresql://localhost:5432/db and user@example.com")).toBe("postgresql://localhost:5432/db and user@example.com");
  });
});
