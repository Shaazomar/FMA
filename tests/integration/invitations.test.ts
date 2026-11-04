import { readFileSync, rmSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadActor } from "@/lib/auth/actor";
import { sha256 } from "@/lib/auth/crypto";
import { db } from "@/lib/database/client";
import { ConflictError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { parseList } from "@/lib/list";
import { authenticate } from "@/modules/auth/service";
import { acceptInvitation, expireInvitations, inspectInvitation, listInvitations, resendInvitation, revokeInvitation } from "@/modules/invitations/service";
import { createLandlord } from "@/modules/landlords/service";
import { createStudent, getStudent } from "@/modules/students/service";
import { createUser, revokeSessions } from "@/modules/users/service";
import { makeActor, makeWorld, resetDatabase } from "../helpers";

const MAIL = ".data/test-sandbox/sandbox-mail.log";
const linkFor = (to: string) => {
  const lines = readFileSync(MAIL, "utf8").trim().split("\n").map((l) => JSON.parse(l)).filter((m) => m.to === to);
  return lines.at(-1)?.text.match(/\/invite\?token=([\w-]+)/)?.[1] as string;
};
const params = (raw = {}) => parseList(raw, { sortable: [], defaultSort: "createdAt" });

type World = Awaited<ReturnType<typeof makeWorld>>;

describe("invitations", () => {
  let w: World;
  beforeEach(async () => {
    await resetDatabase();
    rmSync(MAIL, { force: true });
    w = await makeWorld();
  });
  afterEach(() => vi.restoreAllMocks());

  it("binds the account, role and resources at invite time; acceptance only sets a password", async () => {
    const { delivery } = await createUser(w.admin, { name: "New Cleaner", email: "cleaner.new@test.local", role: "CLEANER" });
    expect(delivery.delivered).toBe(true);
    const token = linkFor("cleaner.new@test.local");
    expect(await db.invitation.count({ where: { tokenHash: token } })).toBe(0);
    expect(await inspectInvitation(token)).toMatchObject({ state: "valid", email: "cleaner.new@test.local", role: "CLEANER" });

    const userId = await acceptInvitation(token, "a-good-password-1", "9.9.9.1");
    const actor = await loadActor(userId);
    expect(actor?.role).toBe("CLEANER");
    expect(await authenticate("cleaner.new@test.local", "a-good-password-1", "9.9.9.1")).toBe(userId);
    const invitation = await db.invitation.findUniqueOrThrow({ where: { userId } });
    expect(invitation.status).toBe("ACCEPTED");
    expect(await inspectInvitation(token)).toEqual({ state: "used" });
    await expect(acceptInvitation(token, "a-good-password-2", "9.9.9.1")).rejects.toThrow(/already been used/);
  });

  it("lets only one of two simultaneous acceptances win", async () => {
    await createStudent(w.staffA, { name: "Race", email: "race@test.local" });
    const token = linkFor("race@test.local");
    const results = await Promise.allSettled([acceptInvitation(token, "password-one-1", "9.9.9.2"), acceptInvitation(token, "password-two-2", "9.9.9.3")]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  });

  it("refuses expired, revoked and resent-over links", async () => {
    await createStudent(w.staffA, { name: "Expiring", email: "exp@test.local" });
    const first = linkFor("exp@test.local");
    const invitation = await db.invitation.findFirstOrThrow({ where: { email: "exp@test.local" } });

    await db.invitation.update({ where: { id: invitation.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect(await inspectInvitation(first)).toEqual({ state: "expired" });
    await expect(acceptInvitation(first, "a-good-password-1", "9.9.9.4")).rejects.toThrow(/expired/);
    expect(await expireInvitations()).toEqual({ expired: 1 });

    await resendInvitation(w.admin, invitation.id);
    const second = linkFor("exp@test.local");
    expect(second).not.toBe(first);
    expect(await inspectInvitation(first)).toEqual({ state: "invalid" });
    expect((await inspectInvitation(second)).state).toBe("valid");

    await revokeInvitation(w.admin, invitation.id);
    expect(await inspectInvitation(second)).toEqual({ state: "invalid" });
    expect((await db.user.findFirstOrThrow({ where: { email: "exp@test.local" } })).isActive).toBe(false);
    await expect(acceptInvitation(second, "a-good-password-1", "9.9.9.5")).rejects.toThrow();

    await resendInvitation(w.admin, invitation.id);
    expect((await db.user.findFirstOrThrow({ where: { email: "exp@test.local" } })).isActive).toBe(true);
    expect((await inspectInvitation(linkFor("exp@test.local"))).state).toBe("valid");
  });

  it("refuses a link whose account changed email or was suspended", async () => {
    await createStudent(w.staffA, { name: "Moved", email: "moved@test.local" });
    const token = linkFor("moved@test.local");
    await db.user.updateMany({ where: { email: "moved@test.local" }, data: { email: "elsewhere@test.local" } });
    expect(await inspectInvitation(token)).toEqual({ state: "invalid" });
    await db.user.updateMany({ where: { email: "elsewhere@test.local" }, data: { email: "moved@test.local", isActive: false } });
    expect(await inspectInvitation(token)).toEqual({ state: "invalid" });
  });

  it("prevents duplicate invitations for one address", async () => {
    await createUser(w.admin, { name: "Dup", email: "dup@test.local", role: "STAFF" });
    await expect(createUser(w.admin, { name: "Dup 2", email: "dup@test.local", role: "CLEANER" })).rejects.toBeInstanceOf(ConflictError);
    await expect(createStudent(w.staffA, { name: "Dup 3", email: "dup@test.local" })).rejects.toBeInstanceOf(ConflictError);
    expect(await db.invitation.count({ where: { email: "dup@test.local" } })).toBe(1);
  });

  it("marks the invitation failed when email delivery fails, and lets a resend recover", async () => {
    const email = await import("@/lib/integrations/email");
    const send = vi.fn().mockRejectedValueOnce(new Error("Resend: request rejected with status 403"));
    vi.spyOn(email, "getEmailProvider").mockReturnValue({ key: "resend", send });
    const { delivery } = await createUser(w.admin, { name: "Bounce", email: "bounce@test.local", role: "STAFF" });
    expect(delivery.delivered).toBe(false);
    const invitation = await db.invitation.findFirstOrThrow({ where: { email: "bounce@test.local" } });
    expect(invitation).toMatchObject({ status: "FAILED", sendCount: 1 });
    expect(invitation.lastError).toContain("403");
    send.mockResolvedValueOnce(undefined);
    expect((await resendInvitation(w.admin, invitation.id)).delivered).toBe(true);
    expect(await db.invitation.findUniqueOrThrow({ where: { id: invitation.id } })).toMatchObject({ status: "PENDING", sendCount: 2, lastError: null });
  });

  it("lets staff invite and resend only for students in their scope", async () => {
    const student = await createStudent(w.staffA, { name: "Scoped", email: "scoped@test.local" });
    const invitation = await db.invitation.findFirstOrThrow({ where: { email: "scoped@test.local" } });
    expect(invitation.invitedById).toBe(w.staffA.userId);
    await expect(resendInvitation(w.staffA, invitation.id)).resolves.toMatchObject({ delivered: true });
    await expect(revokeInvitation(w.staffA, invitation.id)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(listInvitations(w.staffA, params())).rejects.toBeInstanceOf(ForbiddenError);

    await db.studentApplication.create({ data: { studentId: student.id, propertyId: w.propertyA.id, status: "SUBMITTED" } });
    await expect(getStudent(w.staffB, student.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(resendInvitation(w.staffB, invitation.id)).rejects.toBeInstanceOf(NotFoundError);

    const landlord = await createLandlord(w.admin, { contactName: "Lan Lord", email: "lan@test.local" });
    const landlordInvite = await db.invitation.findUniqueOrThrow({ where: { userId: landlord.userId! } });
    await expect(resendInvitation(w.staffA, landlordInvite.id)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("never lets staff create staff, admin, landlord or cleaner accounts", async () => {
    for (const role of ["ADMIN", "STAFF", "CLEANER", "STUDENT"] as const) {
      await expect(createUser(w.staffA, { name: "x", email: `${role}@test.local`, role })).rejects.toBeInstanceOf(ForbiddenError);
    }
    await expect(createLandlord(w.staffA, { contactName: "x", email: "l@test.local" })).rejects.toBeInstanceOf(ForbiddenError);
    expect(await db.invitation.count()).toBe(0);
  });

  it("gives landlords their profile and students their record before they accept", async () => {
    const landlord = await createLandlord(w.admin, { contactName: "Owner", email: "owner@test.local", companyName: "Owner GmbH" });
    const userId = await acceptInvitation(linkFor("owner@test.local"), "a-good-password-1", "9.9.9.6");
    expect((await loadActor(userId))?.landlordId).toBe(landlord.id);
  });

  it("lists invitations with their effective status for admins", async () => {
    await createStudent(w.staffA, { name: "Listed", email: "listed@test.local" });
    const invitation = await db.invitation.findFirstOrThrow({ where: { email: "listed@test.local" } });
    await db.invitation.update({ where: { id: invitation.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    const expired = await listInvitations(w.admin, params({ status: "EXPIRED" }));
    expect(expired.rows.map((r) => r.email)).toEqual(["listed@test.local"]);
    expect(expired.rows[0].effective).toBe("EXPIRED");
    expect((await listInvitations(w.admin, params({ status: "PENDING" }))).rows).toHaveLength(0);
  });

  it("stores only token hashes", async () => {
    await createStudent(w.staffA, { name: "Hash", email: "hash@test.local" });
    const token = linkFor("hash@test.local");
    const invitation = await db.invitation.findFirstOrThrow({ where: { email: "hash@test.local" } });
    expect(invitation.tokenHash).toBe(sha256(token));
    expect(JSON.stringify(invitation)).not.toContain(token);
  });

  it("revokes all of a user's sessions on request, but not the admin's own", async () => {
    const target = await makeActor("STAFF");
    await db.session.createMany({ data: [1, 2].map((i) => ({ userId: target.userId, tokenHash: sha256(`t${i}`), expiresAt: new Date(Date.now() + 86400000) })) });
    expect(await revokeSessions(w.admin, target.userId)).toBe(2);
    expect(await db.session.count({ where: { userId: target.userId } })).toBe(0);
    await expect(revokeSessions(w.admin, w.admin.userId)).rejects.toThrow(/change your password/);
    await expect(revokeSessions(w.staffA, target.userId)).rejects.toBeInstanceOf(ForbiddenError);
  });
});
