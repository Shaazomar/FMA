import { hash } from "@node-rs/argon2";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { sha256 } from "@/lib/auth/crypto";
import { issueSession, resolveSession } from "@/lib/auth/resolve";
import { db } from "@/lib/database/client";
import { verifyAdminAccess } from "@/modules/auth/admin-access";
import { makeActor, resetDatabase } from "../helpers";

const CODE = "correct-horse-access-code";
let encoded = "";
let rotated = "";

const encode = async (code: string) => Buffer.from(await hash(code, { algorithm: 2 })).toString("base64url");

describe("admin access code", () => {
  beforeAll(async () => {
    encoded = await encode(CODE);
    rotated = await encode("a-completely-new-code");
  });
  beforeEach(async () => {
    await resetDatabase();
    vi.stubEnv("ADMIN_ACCESS_CODE_HASH", encoded);
  });
  afterEach(() => vi.unstubAllEnvs());

  const pendingAdmin = async () => {
    const admin = await makeActor("ADMIN");
    const { token } = await issueSession(admin.userId, "admin-pending");
    const session = await db.session.findUniqueOrThrow({ where: { tokenHash: sha256(token) } });
    return { admin, token, session };
  };

  it("grants nothing after the password alone", async () => {
    const { token } = await pendingAdmin();
    expect((await resolveSession(token)).kind).toBe("admin-pending");
  });

  it("replaces the session with a verified one on the right code", async () => {
    const { token, session } = await pendingAdmin();
    const issued = await verifyAdminAccess({ sessionId: session.id, code: CODE, ipAddress: "7.7.7.1" });
    expect(await resolveSession(token)).toEqual({ kind: "none" });
    const state = await resolveSession(issued.token);
    expect(state.kind).toBe("active");
    expect(issued.maxAgeSeconds).toBe(12 * 3600);
    expect(await db.auditLog.count({ where: { action: "admin_access.verified" } })).toBe(1);
  });

  it("rejects a wrong code and records it without the code", async () => {
    const { token, session } = await pendingAdmin();
    await expect(verifyAdminAccess({ sessionId: session.id, code: "wrong-code", ipAddress: "7.7.7.2" })).rejects.toThrow("That access code is not correct.");
    expect((await resolveSession(token)).kind).toBe("admin-pending");
    const entry = await db.auditLog.findFirstOrThrow({ where: { action: "admin_access.failed" } });
    expect(entry.ipAddress).toBe("7.7.7.2");
    expect(JSON.stringify(entry)).not.toContain("wrong-code");
  });

  it("blocks the account after five wrong codes, ends pending sessions, and alerts other admins", async () => {
    const { admin, token, session } = await pendingAdmin();
    const other = await makeActor("ADMIN", "other-admin");
    for (let i = 1; i < 5; i++) {
      await expect(verifyAdminAccess({ sessionId: session.id, code: `wrong-${i}`, ipAddress: "7.7.7.3" })).rejects.toThrow("not correct");
    }
    await expect(verifyAdminAccess({ sessionId: session.id, code: "wrong-5", ipAddress: "7.7.7.3" })).rejects.toThrow(/blocked for 15 minutes/);
    expect(await resolveSession(token)).toEqual({ kind: "none" });
    expect(await db.notification.count({ where: { userId: other.userId, type: "admin_access.locked", channel: "IN_APP" } })).toBe(1);

    // Even the right code is refused during the block, from a fresh sign-in.
    const again = await issueSession(admin.userId, "admin-pending");
    const fresh = await db.session.findUniqueOrThrow({ where: { tokenHash: sha256(again.token) } });
    await expect(verifyAdminAccess({ sessionId: fresh.id, code: CODE, ipAddress: "7.7.7.4" })).rejects.toThrow(/blocked/);
  });

  it("sends every admin back to the code screen when the code is rotated", async () => {
    const { session } = await pendingAdmin();
    const issued = await verifyAdminAccess({ sessionId: session.id, code: CODE, ipAddress: "7.7.7.5" });
    vi.stubEnv("ADMIN_ACCESS_CODE_HASH", rotated);
    expect((await resolveSession(issued.token)).kind).toBe("admin-pending");
  });

  it("fails closed when no code is configured or the value is malformed", async () => {
    const { token, session } = await pendingAdmin();
    for (const value of ["", "not-a-real-hash"]) {
      vi.stubEnv("ADMIN_ACCESS_CODE_HASH", value);
      expect((await resolveSession(token)).kind).toBe("admin-pending");
      await expect(verifyAdminAccess({ sessionId: session.id, code: CODE, ipAddress: "7.7.7.6" })).rejects.toThrow(/not configured/);
    }
  });

  it("does not apply to other roles", async () => {
    const manager = await makeActor("MANAGER");
    const { token } = await issueSession(manager.userId, "standard");
    expect((await resolveSession(token)).kind).toBe("active");
  });

  it("expires verified admin sessions after 12 hours", async () => {
    const { session } = await pendingAdmin();
    const issued = await verifyAdminAccess({ sessionId: session.id, code: CODE, ipAddress: "7.7.7.7" });
    await db.session.updateMany({ where: { tokenHash: sha256(issued.token) }, data: { expiresAt: new Date(Date.now() - 1) } });
    expect(await resolveSession(issued.token)).toEqual({ kind: "none" });
  });
});
