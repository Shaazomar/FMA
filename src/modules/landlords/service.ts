import "server-only";
import { audit } from "@/lib/audit";
import { db } from "@/lib/database/client";
import { ConflictError, NotFoundError } from "@/lib/errors";
import { contains, type ListParams } from "@/lib/list";
import { assertCan, type Actor } from "@/lib/permissions/actor";
import { landlordScope } from "@/lib/permissions/scope";
import { generateAccessLink } from "@/modules/access/service";
import { AccessSubjectType } from "@/generated/prisma/enums";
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
  bankName?: string;
  bankAccountHolder?: string;
  bankIban?: string;
  bankBic?: string;
  paymentNotes?: string;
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
    where: { archivedAt: null, ...landlordScope(actor) },
    select: { id: true, contactName: true, companyName: true },
    orderBy: { contactName: "asc" },
  });
}

export async function getLandlord(actor: Actor, id: string) {
  assertCan(actor, "landlords.read");
  const landlord = await db.landlord.findFirst({
    where: { id, ...landlordScope(actor) },
    include: {
      properties: {
        where: { archivedAt: null },
        include: {
          rooms: { where: { archivedAt: null }, include: { beds: true } },
          invoices: { select: { amount: true, amountPaid: true, status: true } },
        },
      },
      contracts: {
        include: { property: { select: { name: true } }, signatures: true },
        orderBy: { createdAt: "desc" },
      },
      documents: { where: { deletedAt: null }, orderBy: { createdAt: "desc" } },
      accessTokens: { where: { revokedAt: null, expiresAt: { gt: new Date() } }, orderBy: { createdAt: "desc" }, take: 1 },
    },
  });
  if (!landlord) throw new NotFoundError();
  return landlord;
}

export async function createLandlord(actor: Actor, input: LandlordInput) {
  assertCan(actor, "landlords.write");
  const email = input.email.trim().toLowerCase();
  if (await db.landlord.findUnique({ where: { email } })) {
    throw new ConflictError("A landlord with that email address already exists.");
  }
  const landlord = await db.landlord.create({ data: { ...input, email } });
  await audit(actor, { action: "landlord.created", entityType: "Landlord", entityId: landlord.id });
  const link = await generateAccessLink(actor, { subjectType: AccessSubjectType.LANDLORD, subjectId: landlord.id, sendEmail: true });
  return { ...landlord, link };
}

export async function updateLandlord(actor: Actor, id: string, input: LandlordInput) {
  assertCan(actor, "landlords.write");
  await getLandlord(actor, id);
  const email = input.email.trim().toLowerCase();
  const conflict = await db.landlord.findFirst({ where: { email, id: { not: id } } });
  if (conflict) throw new ConflictError("Another landlord already uses that email.");
  await db.landlord.update({ where: { id }, data: { ...input, email } });
  await audit(actor, { action: "landlord.updated", entityType: "Landlord", entityId: id });
}

export async function archiveLandlord(actor: Actor, id: string) {
  assertCan(actor, "landlords.write");
  const landlord = await getLandlord(actor, id);
  if (landlord.properties.length > 0) throw new ConflictError("Reassign or archive this landlord's properties first.");
  await db.landlord.update({ where: { id }, data: { archivedAt: new Date() } });
  await audit(actor, { action: "landlord.archived", entityType: "Landlord", entityId: id });
}
