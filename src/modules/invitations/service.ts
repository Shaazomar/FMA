import "server-only";
import { audit } from "@/lib/audit";
import { hashPassword, newToken, sha256 } from "@/lib/auth/crypto";
import { db, type Tx } from "@/lib/database/client";
import { appUrl } from "@/lib/env";
import { ConflictError, DomainError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { addDays, formatDateTime, titleCase } from "@/lib/format";
import { getEmailProvider } from "@/lib/integrations/email";
import { contains, type ListParams } from "@/lib/list";
import { logger } from "@/lib/logger";
import { can, type Actor } from "@/lib/permissions/actor";
import { studentScope } from "@/lib/permissions/scope";
import { enforceRateLimit } from "@/lib/rate-limit";
import { getSettings } from "@/lib/settings";
import { InvitationStatus, RoleName } from "@/generated/prisma/enums";
import type { Invitation, Prisma } from "@/generated/prisma/client";

// Whether the link still works. Pending and failed-delivery invitations can be
// accepted until they expire; the stored status lags until the daily job runs.
export function effectiveStatus(invitation: Pick<Invitation, "status" | "expiresAt">): InvitationStatus {
  const open = invitation.status === "PENDING" || invitation.status === "FAILED";
  return open && invitation.expiresAt < new Date() ? "EXPIRED" : invitation.status;
}

const inviteLink = (token: string) => `${appUrl()}/invite?token=${token}`;

export type Delivery = { delivered: boolean; previewLink?: string };

// Called inside the transaction that creates the account, so an account never
// exists without its invitation.
export async function createInvitationRecord(tx: Tx, input: { userId: string; email: string; role: RoleName; invitedById: string }) {
  const token = newToken();
  const { invitationExpiryDays } = await getSettings();
  const invitation = await tx.invitation.create({
    data: { ...input, tokenHash: sha256(token), expiresAt: addDays(new Date(), invitationExpiryDays) },
  });
  return { invitationId: invitation.id, token };
}

// Sends after commit. A failed send leaves the invitation FAILED with the error
// visible to the admin, instead of silently pretending it went out.
export async function deliverInvitation(invitationId: string, token: string): Promise<Delivery> {
  const invitation = await db.invitation.findUniqueOrThrow({ where: { id: invitationId }, include: { user: { select: { name: true } } } });
  const settings = await getSettings();
  const provider = getEmailProvider();
  const link = inviteLink(token);
  try {
    await provider.send({
      to: invitation.email,
      subject: `You're invited to ${settings.organizationName}`,
      text: [
        `Hello ${invitation.user.name},`,
        `An account has been created for you as ${titleCase(invitation.role)}. Set your password to get started:`,
        link,
        `This link works once and expires on ${formatDateTime(invitation.expiresAt, settings.timeZone)}. If you were not expecting this email, you can ignore it.`,
      ].join("\n\n"),
    });
    await db.invitation.update({ where: { id: invitationId }, data: { status: "PENDING", sentAt: new Date(), sendCount: { increment: 1 }, lastError: null } });
    // Outside production, when email is simulated, the inviter may copy the link.
    const preview = provider.key === "sandbox" && process.env.NODE_ENV !== "production";
    return { delivered: true, previewLink: preview ? link : undefined };
  } catch (error) {
    logger.error("Invitation email failed", { invitationId, error });
    await db.invitation.update({
      where: { id: invitationId },
      data: { status: "FAILED", sendCount: { increment: 1 }, lastError: error instanceof Error ? error.message.slice(0, 300) : "Email delivery failed" },
    });
    return { delivered: false };
  }
}

export function deliveryMessage(delivery: Delivery, sent = "Invitation sent.") {
  if (!delivery.delivered) return "The account was saved, but the invitation email could not be sent. Resend it from Settings → Invitations.";
  return delivery.previewLink ? `${sent} Email is simulated here, so share this link: ${delivery.previewLink}` : sent;
}

// Admins manage every invitation. Staff with students.write may only resend
// invitations for students they can already see.
async function manageable(actor: Actor, id: string) {
  const invitation = await db.invitation.findUnique({ where: { id }, include: { user: { select: { student: { select: { id: true } } } } } });
  if (!invitation) throw new NotFoundError();
  if (can(actor, "users.manage")) return invitation;
  const studentId = invitation.user.student?.id;
  if (invitation.role === RoleName.STUDENT && studentId && can(actor, "students.write")) {
    if (await db.student.findFirst({ where: { AND: [{ id: studentId }, studentScope(actor)] } })) return invitation;
  }
  throw new NotFoundError();
}

export async function resendInvitation(actor: Actor, id: string) {
  const invitation = await manageable(actor, id);
  if (invitation.status === "ACCEPTED") throw new ConflictError("This invitation has already been accepted.");
  await enforceRateLimit(`invite-resend:${id}`, 5, 3600);
  const { invitationExpiryDays } = await getSettings();
  const token = newToken();
  // A new token replaces the old one, so earlier links stop working.
  await db.$transaction([
    db.invitation.update({
      where: { id },
      data: { tokenHash: sha256(token), status: "PENDING", expiresAt: addDays(new Date(), invitationExpiryDays), revokedAt: null, revokedById: null, lastError: null },
    }),
    ...(invitation.status === "REVOKED" ? [db.user.update({ where: { id: invitation.userId }, data: { isActive: true } })] : []),
  ]);
  await audit(actor, { action: "invitation.resent", entityType: "Invitation", entityId: id });
  return deliverInvitation(id, token);
}

export async function revokeInvitation(actor: Actor, id: string) {
  if (!can(actor, "users.manage")) throw new ForbiddenError();
  const invitation = await manageable(actor, id);
  if (invitation.status === "ACCEPTED") throw new ConflictError("This invitation has already been accepted. Suspend the user instead.");
  await db.$transaction([
    db.invitation.update({
      where: { id },
      // Replacing the hash makes the old link dead even if status handling changes later.
      data: { status: "REVOKED", revokedAt: new Date(), revokedById: actor.userId, tokenHash: sha256(newToken()) },
    }),
    db.user.update({ where: { id: invitation.userId }, data: { isActive: false } }),
    db.session.deleteMany({ where: { userId: invitation.userId } }),
  ]);
  await audit(actor, { action: "invitation.revoked", entityType: "Invitation", entityId: id });
}

export async function listInvitations(actor: Actor, params: ListParams) {
  if (!can(actor, "users.manage")) throw new ForbiddenError();
  const status = params.filter("status");
  const now = new Date();
  const statusWhere: Prisma.InvitationWhereInput =
    status === "EXPIRED"
      ? { OR: [{ status: "EXPIRED" }, { status: { in: ["PENDING", "FAILED"] }, expiresAt: { lt: now } }] }
      : status === "PENDING" || status === "FAILED"
        ? { status, expiresAt: { gte: now } }
        : status === "ACCEPTED" || status === "REVOKED"
          ? { status }
          : {};
  const where: Prisma.InvitationWhereInput = {
    AND: [statusWhere, params.q ? { OR: [{ email: contains(params.q) }, { user: { name: contains(params.q) } }] } : {}],
  };
  const [rows, total] = await Promise.all([
    db.invitation.findMany({
      where,
      include: { user: { select: { name: true, isActive: true } }, invitedBy: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
      skip: params.skip,
      take: params.pageSize,
    }),
    db.invitation.count({ where }),
  ]);
  return { rows: rows.map((r) => ({ ...r, effective: effectiveStatus(r) })), total };
}

export async function invitationForUser(actor: Actor, userId: string) {
  const invitation = await db.invitation.findUnique({ where: { userId } });
  if (!invitation) return null;
  try {
    await manageable(actor, invitation.id);
  } catch {
    return null;
  }
  return { ...invitation, effective: effectiveStatus(invitation) };
}

// ------------------------------------------------------------------ Public side

export type InvitationView =
  | { state: "valid"; name: string; email: string; role: RoleName; expiresAt: Date }
  | { state: "invalid" | "expired" | "used" | "revoked" };

export const INVITATION_PROBLEMS: Record<Exclude<InvitationView["state"], "valid">, string> = {
  invalid: "This invitation link is not valid.",
  expired: "This invitation has expired. Ask the person who invited you to send a new one.",
  used: "This invitation has already been used. Sign in instead.",
  revoked: "This invitation was cancelled.",
};

// Read-only: opening the link never consumes it, so email link scanners that
// prefetch URLs cannot use it up.
export async function inspectInvitation(token: string): Promise<InvitationView> {
  const invitation = await db.invitation.findUnique({ where: { tokenHash: sha256(token) }, include: { user: true } });
  if (!invitation) return { state: "invalid" };
  const status = effectiveStatus(invitation);
  if (status === "ACCEPTED") return { state: "used" };
  if (status === "REVOKED") return { state: "revoked" };
  if (status === "EXPIRED") return { state: "expired" };
  const { user } = invitation;
  if (!user.isActive || user.passwordHash || user.email !== invitation.email) return { state: "invalid" };
  return { state: "valid", name: user.name, email: user.email, role: invitation.role, expiresAt: invitation.expiresAt };
}

export async function isInvitationToken(token: string) {
  return (await db.invitation.count({ where: { tokenHash: sha256(token) } })) > 0;
}

// The account, email and role come from the invitation. The form supplies only
// the password, so nobody can choose their own role or account.
export async function acceptInvitation(token: string, password: string, ipAddress: string) {
  await enforceRateLimit(`invite-accept:${ipAddress}`, 20, 900);
  const view = await inspectInvitation(token);
  if (view.state !== "valid") throw new DomainError(INVITATION_PROBLEMS[view.state]);
  const passwordHash = await hashPassword(password);
  const userId = await db.$transaction(async (tx) => {
    const invitation = await tx.invitation.findUniqueOrThrow({ where: { tokenHash: sha256(token) } });
    // Conditional on the current state, so two concurrent submissions cannot both succeed.
    const { count } = await tx.invitation.updateMany({
      where: { id: invitation.id, status: { in: ["PENDING", "FAILED"] }, expiresAt: { gt: new Date() } },
      data: { status: "ACCEPTED", acceptedAt: new Date() },
    });
    if (count === 0) throw new DomainError(INVITATION_PROBLEMS.used);
    const activated = await tx.user.updateMany({
      where: { id: invitation.userId, email: invitation.email, passwordHash: null, isActive: true },
      data: { passwordHash, emailVerifiedAt: new Date() },
    });
    if (activated.count === 0) throw new DomainError(INVITATION_PROBLEMS.invalid);
    await tx.auditLog.create({ data: { actorId: invitation.userId, actorLabel: invitation.email, action: "invitation.accepted", entityType: "Invitation", entityId: invitation.id, ipAddress } });
    return invitation.userId;
  });
  return userId;
}

export async function expireInvitations(now = new Date()) {
  const { count } = await db.invitation.updateMany({ where: { status: { in: ["PENDING", "FAILED"] }, expiresAt: { lt: now } }, data: { status: "EXPIRED" } });
  return { expired: count };
}
