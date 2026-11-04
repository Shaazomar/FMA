import "server-only";
import { audit } from "@/lib/audit";
import { db } from "@/lib/database/client";
import { ConflictError, NotFoundError } from "@/lib/errors";
import { contains, type ListParams } from "@/lib/list";
import { assertCan, type Actor } from "@/lib/permissions/actor";
import { landlordScope } from "@/lib/permissions/scope";
import { createInvitationRecord, deliverInvitation } from "@/modules/invitations/service";
import { createUserWithRole } from "@/modules/users/service";
import { RoleName } from "@/generated/prisma/enums";
import type { Prisma } from "@/generated/prisma/client";

export type LandlordInput = {
  contactName: string;
  email: string;
  companyName?: string;
  phone?: string;
  addressLine?: string;
  city?: string;
  postcode?: string;
  country?: string;
  taxNumber?: string;
  notes?: string;
};

export async function listLandlords(actor: Actor, params: ListParams) {
  assertCan(actor, "landlords.read");
  const where: Prisma.LandlordWhereInput = {
    ...landlordScope(actor),
    archivedAt: null,
    ...(params.q ? { OR: [{ contactName: contains(params.q) }, { companyName: contains(params.q) }, { email: contains(params.q) }] } : {}),
  };
  const [rows, total] = await Promise.all([
    db.landlord.findMany({
      where,
      include: { _count: { select: { properties: true } } },
      orderBy: params.sort === "name" ? { contactName: params.dir } : { createdAt: params.dir },
      skip: params.skip,
      take: params.pageSize,
    }),
    db.landlord.count({ where }),
  ]);
  return { rows, total };
}

export async function landlordOptions(actor: Actor) {
  return db.landlord.findMany({
    where: { archivedAt: null, ...(actor.role === RoleName.ADMIN || actor.role === RoleName.STAFF ? {} : landlordScope(actor)) },
    select: { id: true, contactName: true, companyName: true },
    orderBy: { contactName: "asc" },
  });
}

export async function getLandlord(actor: Actor, id: string) {
  assertCan(actor, "landlords.read");
  const landlord = await db.landlord.findFirst({
    where: { id, ...landlordScope(actor) },
    include: {
      properties: { where: { archivedAt: null }, include: { rooms: { where: { archivedAt: null }, include: { beds: true } } } },
      documents: { where: { deletedAt: null }, orderBy: { createdAt: "desc" } },
    },
  });
  if (!landlord) throw new NotFoundError();
  return landlord;
}

export async function createLandlord(actor: Actor, input: LandlordInput) {
  assertCan(actor, "landlords.write");
  const { landlord, invite } = await db.$transaction(async (tx) => {
    const user = await createUserWithRole({ name: input.contactName, email: input.email, phone: input.phone, role: RoleName.LANDLORD }, tx);
    const landlord = await tx.landlord.create({ data: { ...input, email: user.email, userId: user.id } });
    const invite = await createInvitationRecord(tx, { userId: user.id, email: user.email, role: RoleName.LANDLORD, invitedById: actor.userId });
    return { landlord, invite };
  });
  await audit(actor, { action: "landlord.created", entityType: "Landlord", entityId: landlord.id });
  return { ...landlord, delivery: await deliverInvitation(invite.invitationId, invite.token) };
}

export async function updateLandlord(actor: Actor, id: string, input: LandlordInput) {
  assertCan(actor, "landlords.write");
  await getLandlord(actor, id);
  await db.landlord.update({ where: { id }, data: { ...input, email: undefined } });
  await audit(actor, { action: "landlord.updated", entityType: "Landlord", entityId: id });
}

export async function archiveLandlord(actor: Actor, id: string) {
  assertCan(actor, "landlords.write");
  const landlord = await getLandlord(actor, id);
  if (landlord.properties.length > 0) throw new ConflictError("Reassign or archive this landlord's properties first.");
  await db.landlord.update({ where: { id }, data: { archivedAt: new Date() } });
  await audit(actor, { action: "landlord.archived", entityType: "Landlord", entityId: id });
}
