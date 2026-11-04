import "server-only";
import { audit } from "@/lib/audit";
import { db } from "@/lib/database/client";
import { ConflictError, DomainError, NotFoundError, pgConstraint } from "@/lib/errors";
import { contains, enumFilter, type ListParams } from "@/lib/list";
import { assertCan, type Actor } from "@/lib/permissions/actor";
import { allocationScope, propertyScope } from "@/lib/permissions/scope";
import { getSettings } from "@/lib/settings";
import { generateContractDocument } from "@/modules/contracts/service";
import { nextNumber } from "@/modules/rent/numbering";
import { notify } from "@/modules/notifications/service";
import { AllocationStatus, BedStatus, RoleName } from "@/generated/prisma/enums";
import type { Prisma } from "@/generated/prisma/client";

export type AllocateInput = { applicationId: string; bedId: string; startDate: Date; endDate: Date; depositAmount: number };

const allocationInclude = {
  student: { include: { user: { select: { name: true, email: true } } } },
  bed: { include: { room: { include: { property: { select: { id: true, name: true } } } } } },
  agreement: { include: { contracts: { orderBy: { createdAt: "desc" as const }, take: 1 } } },
} satisfies Prisma.RoomAllocationInclude;

export async function listAllocations(actor: Actor, params: ListParams) {
  assertCan(actor, "allocations.read");
  const status = enumFilter(params.filter("status"), AllocationStatus);
  const propertyId = params.filter("property");
  const where: Prisma.RoomAllocationWhereInput = {
    AND: [
      allocationScope(actor),
      status ? { status } : {},
      propertyId ? { bed: { room: { propertyId } } } : {},
      params.q ? { OR: [{ student: { user: { name: contains(params.q) } } }, { bed: { room: { roomNumber: contains(params.q) } } }] } : {},
    ],
  };
  const [rows, total] = await Promise.all([
    db.roomAllocation.findMany({
      where,
      include: allocationInclude,
      orderBy: params.sort === "start" ? { startDate: params.dir } : { createdAt: params.dir },
      skip: params.skip,
      take: params.pageSize,
    }),
    db.roomAllocation.count({ where }),
  ]);
  return { rows, total };
}

export async function getAllocation(actor: Actor, id: string) {
  assertCan(actor, "allocations.read");
  const allocation = await db.roomAllocation.findFirst({ where: { AND: [{ id }, allocationScope(actor)] }, include: allocationInclude });
  if (!allocation) throw new NotFoundError();
  return allocation;
}

// The exclusion constraints in the migration are the guarantee against double
// booking. Everything before the insert only produces friendlier errors.
export async function allocateRoom(actor: Actor, input: AllocateInput) {
  assertCan(actor, "allocations.write");
  if (input.endDate <= input.startDate) throw new DomainError("End date must be after the start date.", { endDate: "Must be after the start date." });
  const application = await db.studentApplication.findFirst({ where: { id: input.applicationId, status: "APPROVED", property: propertyScope(actor) } });
  if (!application) throw new DomainError("Only approved applications can be allocated.", { applicationId: "Choose an approved application." });
  const bed = await db.bed.findFirst({
    where: { id: input.bedId, room: { archivedAt: null, property: { ...propertyScope(actor), archivedAt: null } } },
    include: { room: true },
  });
  if (!bed) throw new DomainError("Choose an available bed.", { bedId: "Choose an available bed." });
  if (bed.status !== BedStatus.IN_SERVICE) throw new ConflictError("That bed is out of service.");

  const settings = await getSettings();
  const reference = await nextNumber("agreement");
  try {
    const { allocation, contract } = await db.$transaction(async (tx) => {
      // Racing exclusion checks deadlock each other, and repeated deadlock rounds
      // can abort every request, including the one that should win. Queuing on
      // these locks, always in sorted order, lets the first through and gives the
      // rest an immediate constraint error.
      for (const key of [`bed:${bed.id}`, `student:${application.studentId}`].sort()) {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
      }
      const allocation = await tx.roomAllocation.create({
        data: {
          studentId: application.studentId,
          bedId: bed.id,
          applicationId: application.id,
          startDate: input.startDate,
          endDate: input.endDate,
          createdById: actor.userId,
        },
      });
      const agreement = await tx.rentalAgreement.create({
        data: {
          allocationId: allocation.id,
          studentId: application.studentId,
          propertyId: bed.room.propertyId,
          reference,
          startDate: input.startDate,
          endDate: input.endDate,
          monthlyRent: bed.room.monthlyRent,
          depositAmount: input.depositAmount,
          currency: settings.currency,
          terms: settings.agreementTerms,
        },
      });
      const contract = await tx.contract.create({ data: { rentalAgreementId: agreement.id, studentId: application.studentId } });
      await tx.student.update({ where: { id: application.studentId }, data: { status: "ALLOCATED" } });
      await audit(actor, { action: "allocation.created", entityType: "RoomAllocation", entityId: allocation.id, metadata: { bedId: bed.id } }, tx);
      return { allocation, contract };
    }, { maxWait: 5_000, timeout: 15_000 });
    await generateContractDocument(contract.id);
    const student = await db.student.findUniqueOrThrow({ where: { id: application.studentId } });
    await notify({
      userId: student.userId,
      type: "allocation.created",
      title: "Room allocated",
      body: `You have been allocated room ${bed.room.roomNumber}. Your rental agreement will follow.`,
      link: "/student/agreement",
      dedupeKey: `allocation:${allocation.id}`,
    });
    return allocation;
  } catch (error) {
    const constraint = pgConstraint(error);
    if (constraint === "allocation_no_bed_overlap") throw new ConflictError("That bed is already allocated for an overlapping period.");
    if (constraint === "allocation_no_student_overlap") throw new ConflictError("That student already has an allocation for an overlapping period.");
    throw error;
  }
}

async function liveAllocationsRemain(studentId: string, exceptId: string) {
  return (await db.roomAllocation.count({ where: { studentId, id: { not: exceptId }, status: { in: ["RESERVED", "ACTIVE"] } } })) > 0;
}

export async function cancelAllocation(actor: Actor, id: string) {
  assertCan(actor, "allocations.write");
  const allocation = await getAllocation(actor, id);
  if (allocation.status !== "RESERVED") throw new ConflictError("Only reserved allocations can be cancelled. End an active allocation instead.");
  await db.$transaction(async (tx) => {
    await tx.roomAllocation.update({ where: { id }, data: { status: "CANCELLED" } });
    if (allocation.agreement) {
      await tx.rentalAgreement.update({ where: { id: allocation.agreement.id }, data: { status: "TERMINATED" } });
      await tx.contract.updateMany({ where: { rentalAgreementId: allocation.agreement.id, status: { notIn: ["SIGNED", "CANCELLED"] } }, data: { status: "CANCELLED" } });
    }
    await tx.student.update({ where: { id: allocation.studentId }, data: { status: "APPROVED" } });
    await audit(actor, { action: "allocation.cancelled", entityType: "RoomAllocation", entityId: id }, tx);
  });
}

export async function closeAllocation(id: string, endDate: Date | null) {
  const allocation = await db.roomAllocation.findUniqueOrThrow({ where: { id }, include: { agreement: true } });
  const remains = await liveAllocationsRemain(allocation.studentId, id);
  await db.$transaction(async (tx) => {
    await tx.roomAllocation.update({ where: { id }, data: { status: "ENDED", ...(endDate ? { endDate } : {}) } });
    if (allocation.agreement) {
      await tx.rentalAgreement.update({ where: { id: allocation.agreement.id }, data: { status: "ENDED" } });
      await tx.rentSchedule.updateMany({ where: { rentalAgreementId: allocation.agreement.id }, data: { isActive: false, ...(endDate ? { endDate } : {}) } });
    }
    if (!remains) await tx.student.update({ where: { id: allocation.studentId }, data: { status: "FORMER" } });
  });
}

export async function endAllocation(actor: Actor, id: string, endDate: Date) {
  assertCan(actor, "allocations.write");
  const allocation = await getAllocation(actor, id);
  if (allocation.status !== "ACTIVE") throw new ConflictError("Only active allocations can be ended.");
  if (endDate <= allocation.startDate) throw new DomainError("End date must be after the start date.", { endDate: "Must be after the start date." });
  await closeAllocation(id, endDate);
  await audit(actor, { action: "allocation.ended", entityType: "RoomAllocation", entityId: id });
}

export async function currentAllocation(studentId: string) {
  return db.roomAllocation.findFirst({
    where: { studentId, status: { in: ["RESERVED", "ACTIVE"] } },
    include: { bed: { include: { room: { include: { property: true } } } }, agreement: true },
    orderBy: { startDate: "desc" },
  });
}

export const isAllocationManager = (actor: Actor) => actor.role === RoleName.ADMIN || actor.role === RoleName.STAFF;
