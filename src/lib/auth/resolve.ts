import "server-only";
import { db, type Tx } from "@/lib/database/client";
import type { Actor } from "@/lib/permissions/actor";
import { RoleName } from "@/generated/prisma/enums";
import { loadActor } from "./actor";
import { adminAccessKey } from "./admin-access";
import { newToken, sha256 } from "./crypto";

// Session lifecycle without any Next.js request APIs, so it can be tested.
export type SessionKind = "standard" | "admin-pending" | "admin-verified";

const LIFETIME_MS: Record<SessionKind, number> = {
  standard: 7 * 86_400_000,
  // Long enough to type a code, short enough that a stolen password alone is useless.
  "admin-pending": 15 * 60_000,
  // Fixed from verification and never extended.
  "admin-verified": 12 * 3_600_000,
};
const TOUCH_INTERVAL_MS = 3_600_000;

export type SessionState =
  | { kind: "none" }
  | { kind: "active"; actor: Actor; sessionId: string }
  | { kind: "admin-pending"; sessionId: string; userId: string; email: string };

const NONE: SessionState = { kind: "none" };

export async function issueSession(userId: string, kind: SessionKind, meta: { ipAddress?: string; userAgent?: string } = {}, client: Tx | typeof db = db) {
  const token = newToken();
  await client.session.create({
    data: {
      userId,
      tokenHash: sha256(token),
      expiresAt: new Date(Date.now() + LIFETIME_MS[kind]),
      ...meta,
      ...(kind === "admin-verified" ? { accessVerifiedAt: new Date(), accessCodeKey: adminAccessKey() } : {}),
    },
  });
  return { token, maxAgeSeconds: Math.floor(LIFETIME_MS[kind] / 1000) };
}

export async function resolveSession(token: string | undefined): Promise<SessionState> {
  if (!token) return NONE;
  const session = await db.session.findUnique({ where: { tokenHash: sha256(token) } });
  if (!session || session.expiresAt < new Date()) return NONE;
  const actor = await loadActor(session.userId);
  if (!actor) return NONE;

  if (actor.role === RoleName.ADMIN) {
    // An admin session is only usable after the code was verified, and only
    // while the configured code is still the one it was verified against.
    const key = adminAccessKey();
    const verified = session.accessVerifiedAt !== null && key !== null && session.accessCodeKey === key;
    return verified
      ? { kind: "active", actor, sessionId: session.id }
      : { kind: "admin-pending", sessionId: session.id, userId: actor.userId, email: actor.email };
  }

  if (Date.now() - session.lastSeenAt.getTime() > TOUCH_INTERVAL_MS) {
    await db.session.update({
      where: { id: session.id },
      data: { lastSeenAt: new Date(), expiresAt: new Date(Date.now() + LIFETIME_MS.standard) },
    });
  }
  return { kind: "active", actor, sessionId: session.id };
}
