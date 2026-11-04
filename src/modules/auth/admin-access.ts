import "server-only";
import { db } from "@/lib/database/client";
import { DomainError } from "@/lib/errors";
import { adminAccessConfigured, adminCodeMatches } from "@/lib/auth/admin-access";
import { issueSession } from "@/lib/auth/resolve";
import { clearCounter, enforceRateLimit, incrementCounter, readCounter } from "@/lib/rate-limit";
import { notify } from "@/modules/notifications/service";
import { RoleName } from "@/generated/prisma/enums";
import type { Prisma } from "@/generated/prisma/client";

export const MAX_CODE_FAILURES = 5;
const LOCK_SECONDS = 15 * 60;
const LOCKED = "Too many incorrect codes. Admin access is blocked for 15 minutes.";

// Audit entries record who, from where and what happened. Never the code.
async function record(user: { id: string; email: string }, action: string, ipAddress: string, metadata?: Prisma.InputJsonValue) {
  await db.auditLog.create({ data: { actorId: user.id, actorLabel: user.email, action, entityType: "Session", ipAddress, metadata } });
}

async function alertOtherAdmins(user: { id: string; email: string }) {
  const admins = await db.user.findMany({
    where: { id: { not: user.id }, isActive: true, roles: { some: { role: { name: RoleName.ADMIN } } } },
    select: { id: true },
  });
  const window = Math.floor(Date.now() / (LOCK_SECONDS * 1000));
  await notify(
    admins.map((a) => ({
      userId: a.id,
      type: "admin_access.locked",
      title: "Admin access blocked after failed codes",
      body: `Admin access for ${user.email} was blocked after ${MAX_CODE_FAILURES} incorrect access codes. If this was not them, reset their password and rotate the access code.`,
      link: "/bo/settings/audit",
      dedupeKey: `admin-lock:${user.id}:${window}`,
    })),
  );
}

// Checks the code for a session that passed password sign-in. Success replaces
// that session with a new token, so a session captured before verification
// never gains admin rights.
export async function verifyAdminAccess(input: { sessionId: string; code: string; ipAddress: string; userAgent?: string }) {
  if (!adminAccessConfigured()) throw new DomainError("Admin access is not configured on this server.");
  const session = await db.session.findUnique({ where: { id: input.sessionId }, include: { user: { select: { id: true, email: true } } } });
  if (!session || session.expiresAt < new Date()) throw new DomainError("Your sign-in has expired. Please sign in again.");
  const { user } = session;
  const failures = `admin-code-fail:${user.id}`;

  await enforceRateLimit(`admin-code-ip:${input.ipAddress}`, 20, LOCK_SECONDS);
  if ((await readCounter(failures)) >= MAX_CODE_FAILURES) {
    await record(user, "admin_access.blocked", input.ipAddress);
    throw new DomainError(LOCKED);
  }

  if (!(await adminCodeMatches(input.code))) {
    const count = await incrementCounter(failures, LOCK_SECONDS);
    await record(user, "admin_access.failed", input.ipAddress, { failures: count });
    if (count >= MAX_CODE_FAILURES) {
      await db.session.deleteMany({ where: { userId: user.id, accessVerifiedAt: null } });
      await record(user, "admin_access.locked", input.ipAddress);
      await alertOtherAdmins(user);
      throw new DomainError(LOCKED);
    }
    throw new DomainError("That access code is not correct.");
  }

  await clearCounter(failures);
  const issued = await db.$transaction(async (tx) => {
    await tx.session.delete({ where: { id: session.id } });
    return issueSession(user.id, "admin-verified", { ipAddress: input.ipAddress, userAgent: input.userAgent }, tx);
  });
  await record(user, "admin_access.verified", input.ipAddress);
  return issued;
}
