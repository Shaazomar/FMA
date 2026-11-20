import "server-only";
import { audit } from "@/lib/audit";
import { db } from "@/lib/database/client";
import { ConflictError, DomainError, NotFoundError } from "@/lib/errors";
import { assertCan, type Actor } from "@/lib/permissions/actor";
import { contains, type ListParams } from "@/lib/list";
import { createInvitationRecord, deliverInvitation } from "@/modules/invitations/service";
import { RoleName } from "@/generated/prisma/enums";
import type { Prisma } from "@/generated/prisma/client";

export async function createUserWithRole(data: { name: string; email: string; phone?: string; role: RoleName }, tx: Prisma.TransactionClient = db) {
  if (await tx.user.findUnique({ where: { email: data.email } })) throw new ConflictError("A user or invitation with that email already exists.");
  const role = await tx.role.findUniqueOrThrow({ where: { name: data.role } });
  return tx.user.create({
    data: { name: data.name, email: data.email, phone: data.phone, roles: { create: { roleId: role.id } } },
  });
}

export async function createUser(actor: Actor, input: { name: string; email: string; phone?: string; role: RoleName }) {
  assertCan(actor, "users.manage");
  const { user, invite } = await db.$transaction(async (tx) => {
    const created = await createUserWithRole(input, tx);
    const invite = await createInvitationRecord(tx, { userId: created.id, email: created.email, role: input.role, invitedById: actor.userId });
    return { user: created, invite };
  });
  await audit(actor, { action: "user.invited", entityType: "User", entityId: user.id, metadata: { role: input.role } });
  return { user, delivery: await deliverInvitation(invite.invitationId, invite.token) };
}

export async function listUsers(actor: Actor, params: ListParams) {
  assertCan(actor, "users.manage");
  const role = params.filter("role");
  const where: Prisma.UserWhereInput = {
    ...(params.q ? { OR: [{ name: contains(params.q) }, { email: contains(params.q) }] } : {}),
    ...(role && role in RoleName ? { roles: { some: { role: { name: role as RoleName } } } } : {}),
  };
  const [rows, total] = await Promise.all([
    db.user.findMany({
      where,
      include: {
        roles: { include: { role: true } },
        propertyAssignments: { include: { property: { select: { id: true, name: true } } } },
        managerPermissions: { include: { permission: true } },
        invitation: { select: { id: true, status: true, expiresAt: true } },
      },
      orderBy: params.sort === "email" ? { email: params.dir } : params.sort === "name" ? { name: params.dir } : { createdAt: params.dir },
      skip: params.skip,
      take: params.pageSize,
    }),
    db.user.count({ where }),
  ]);
  return { rows, total };
}

export async function setUserActive(actor: Actor, userId: string, isActive: boolean) {
  assertCan(actor, "users.manage");
  if (userId === actor.userId) throw new DomainError("You cannot deactivate your own account.");
  await db.$transaction([
    db.user.update({ where: { id: userId }, data: { isActive } }),
    ...(isActive ? [] : [db.session.deleteMany({ where: { userId } })]),
  ]);
  await audit(actor, { action: isActive ? "user.activated" : "user.deactivated", entityType: "User", entityId: userId });
}

export async function setUserRole(actor: Actor, userId: string, role: RoleName) {
  assertCan(actor, "users.manage");
  if (userId === actor.userId) throw new DomainError("You cannot change your own role.");
  const user = await db.user.findUnique({ where: { id: userId } });
  if (!user) throw new NotFoundError();
  const target = await db.role.findUniqueOrThrow({ where: { name: role } });
  await db.$transaction([
    db.userRole.deleteMany({ where: { userId } }),
    db.userRole.create({ data: { userId, roleId: target.id } }),
    db.session.deleteMany({ where: { userId } }),
  ]);
  await audit(actor, { action: "user.role_changed", entityType: "User", entityId: userId, metadata: { role } });
}

export async function revokeSessions(actor: Actor, userId: string) {
  assertCan(actor, "users.manage");
  if (userId === actor.userId) throw new DomainError("To sign yourself out everywhere, change your password.");
  const { count } = await db.session.deleteMany({ where: { userId } });
  await audit(actor, { action: "user.sessions_revoked", entityType: "User", entityId: userId, metadata: { count } });
  return count;
}

export async function setManagerProperties(actor: Actor, userId: string, propertyIds: string[]) {
  assertCan(actor, "users.manage");
  await db.$transaction([
    db.staffPropertyAssignment.deleteMany({ where: { userId } }),
    db.staffPropertyAssignment.createMany({ data: propertyIds.map((propertyId) => ({ userId, propertyId })) }),
  ]);
  await audit(actor, { action: "user.properties_assigned", entityType: "User", entityId: userId, metadata: { propertyIds } });
}

export async function setManagerPermissions(actor: Actor, userId: string, permissionIds: string[]) {
  assertCan(actor, "roles.manage");
  const managerRole = await db.role.findUniqueOrThrow({ where: { name: RoleName.MANAGER }, include: { permissions: true } });
  const allPermissions = await db.permission.findMany();
  const roleGranted = new Set(managerRole.permissions.map((rp) => rp.permissionId));
  const selected = new Set(permissionIds);

  // Store explicit overrides relative to the MANAGER role baseline (or clear overrides if identical)
  const overrides = allPermissions
    .filter((p) => selected.has(p.id) !== roleGranted.has(p.id))
    .map((p) => ({ userId, permissionId: p.id, granted: selected.has(p.id) }));

  await db.$transaction([
    db.managerPermissions.deleteMany({ where: { userId } }),
    ...(overrides.length ? [db.managerPermissions.createMany({ data: overrides })] : []),
  ]);
  await audit(actor, { action: "manager.permissions_changed", entityType: "User", entityId: userId, metadata: { count: permissionIds.length } });
}

export async function rolePermissionMatrix(actor: Actor) {
  assertCan(actor, "roles.manage");
  const [roles, permissions] = await Promise.all([
    db.role.findMany({ include: { permissions: true } }),
    db.permission.findMany({ orderBy: { key: "asc" } }),
  ]);
  return { roles, permissions };
}

export async function setRolePermissions(actor: Actor, role: RoleName, permissionIds: string[]) {
  assertCan(actor, "roles.manage");
  if (role === RoleName.ADMIN) throw new DomainError("Admin permissions cannot be edited, to avoid locking everyone out.");
  const target = await db.role.findUniqueOrThrow({ where: { name: role } });
  await db.$transaction([
    db.rolePermission.deleteMany({ where: { roleId: target.id } }),
    db.rolePermission.createMany({ data: permissionIds.map((permissionId) => ({ roleId: target.id, permissionId })) }),
  ]);
  await audit(actor, { action: "role.permissions_changed", entityType: "Role", entityId: target.id, metadata: { role, count: permissionIds.length } });
}

export async function listAuditLogs(actor: Actor, params: ListParams) {
  assertCan(actor, "audit.read");
  const where: Prisma.AuditLogWhereInput = params.q
    ? { OR: [{ action: contains(params.q) }, { actorLabel: contains(params.q) }, { entityType: contains(params.q) }] }
    : {};
  const [rows, total] = await Promise.all([
    db.auditLog.findMany({ where, orderBy: { createdAt: "desc" }, skip: params.skip, take: params.pageSize }),
    db.auditLog.count({ where }),
  ]);
  return { rows, total };
}
