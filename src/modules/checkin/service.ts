import "server-only";
import { audit } from "@/lib/audit";
import { sha256 } from "@/lib/auth/crypto";
import { db } from "@/lib/database/client";
import { ConflictError, DomainError, NotFoundError } from "@/lib/errors";
import { formatDate, formatMoney, titleCase } from "@/lib/format";
import { getStorage } from "@/lib/integrations/storage";
import { assertCan, type Actor } from "@/lib/permissions/actor";
import { allocationScope, checkInScope, checkOutScope } from "@/lib/permissions/scope";
import { renderInspectionDocument } from "@/lib/pdf";
import { getSettings } from "@/lib/settings";
import { syncRoomStatusFromAllocations } from "@/modules/properties/service";
import { notify } from "@/modules/notifications/service";
import { DepositStatus, DocumentCategory, RoomStatus } from "@/generated/prisma/enums";
import type { Prisma } from "@/generated/prisma/client";

export type InventoryItem = { item: string; condition: string; quantity: number; notes?: string };

export async function listCheckInsAndOuts(actor: Actor) {
  assertCan(actor, "checkin.read");
  const [checkIns, checkOuts, readyForCheckIn, readyForCheckOut] = await Promise.all([
    db.checkIn.findMany({
      where: checkInScope(actor),
      include: {
        student: { select: { id: true, name: true } },
        property: { select: { id: true, name: true } },
        room: { select: { roomNumber: true } },
        bed: { select: { label: true } },
        photos: true,
      },
      orderBy: { checkInDate: "desc" },
      take: 100,
    }),
    db.checkOut.findMany({
      where: checkOutScope(actor),
      include: {
        student: { select: { id: true, name: true } },
        property: { select: { id: true, name: true } },
        room: { select: { roomNumber: true } },
        bed: { select: { label: true } },
        photos: true,
      },
      orderBy: { checkOutDate: "desc" },
      take: 100,
    }),
    db.roomAllocation.findMany({
      where: {
        AND: [allocationScope(actor), { status: { in: ["RESERVED", "ACTIVE"] }, checkIn: null }],
      },
      include: {
        student: { select: { id: true, name: true } },
        bed: { include: { room: { include: { property: { select: { id: true, name: true } } } } } },
        agreement: { include: { deposit: true, contracts: { orderBy: { createdAt: "desc" }, take: 1 } } },
      },
      orderBy: { startDate: "asc" },
    }),
    db.roomAllocation.findMany({
      where: {
        AND: [allocationScope(actor), { status: "ACTIVE", checkOut: null }],
      },
      include: {
        student: { select: { id: true, name: true } },
        bed: { include: { room: { include: { property: { select: { id: true, name: true } } } } } },
        agreement: { include: { deposit: true } },
      },
      orderBy: { endDate: "asc" },
    }),
  ]);
  return { checkIns, checkOuts, readyForCheckIn, readyForCheckOut };
}

export async function createCheckIn(
  actor: Actor,
  input: {
    allocationId: string;
    checkInDate: Date;
    roomCondition: string;
    inventory: InventoryItem[];
    depositConfirmed: boolean;
    signedDocsVerified: boolean;
    notes?: string;
    photoStorageKey?: string;
  },
) {
  assertCan(actor, "checkin.write");
  const allocation = await db.roomAllocation.findFirst({
    where: { AND: [{ id: input.allocationId }, allocationScope(actor)] },
    include: {
      student: { select: { name: true, email: true } },
      bed: { include: { room: { include: { property: { select: { name: true } } } } } },
      agreement: { include: { deposit: true } },
      checkIn: true,
    },
  });
  if (!allocation) throw new NotFoundError();
  if (allocation.checkIn) throw new ConflictError("Check-in has already been recorded for this allocation.");
  if (allocation.status !== "RESERVED" && allocation.status !== "ACTIVE") {
    throw new ConflictError("Only reserved or active allocations can be checked in.");
  }

  const checkIn = await db.$transaction(async (tx) => {
    const created = await tx.checkIn.create({
      data: {
        allocationId: allocation.id,
        studentId: allocation.studentId,
        propertyId: allocation.bed.room.propertyId,
        roomId: allocation.bed.roomId,
        bedId: allocation.bedId,
        checkInDate: input.checkInDate,
        roomCondition: input.roomCondition,
        inventory: input.inventory as unknown as Prisma.InputJsonValue,
        depositConfirmed: input.depositConfirmed,
        signedDocsVerified: input.signedDocsVerified,
        notes: input.notes,
        conductedById: actor.userId,
        ...(input.photoStorageKey ? { photos: { create: { storageKey: input.photoStorageKey, caption: "Check-in inspection" } } } : {}),
      },
    });
    await tx.roomAllocation.update({ where: { id: allocation.id }, data: { status: "ACTIVE" } });
    await tx.student.update({ where: { id: allocation.studentId }, data: { status: "ACTIVE" } });
    if (allocation.applicationId) {
      await tx.studentApplication.update({ where: { id: allocation.applicationId }, data: { status: "ACTIVE" } });
    }
    if (input.depositConfirmed && allocation.agreement?.deposit && allocation.agreement.deposit.status === DepositStatus.PENDING) {
      await tx.deposit.update({
        where: { id: allocation.agreement.deposit.id },
        data: { amountPaid: allocation.agreement.deposit.amount, status: DepositStatus.HELD, paidAt: new Date() },
      });
    }
    await syncRoomStatusFromAllocations(allocation.bed.roomId, tx);
    await audit(actor, { action: "checkin.completed", entityType: "CheckIn", entityId: created.id, metadata: { allocationId: allocation.id } }, tx);
    return created;
  });

  const settings = await getSettings();
  const checkInPdf = await renderInspectionDocument({
    organization: settings.organizationName,
    heading: "Check-in Inspection & Inventory Form",
    reference: `CI-${checkIn.id.slice(-8).toUpperCase()}`,
    rows: [
      ["Student", `${allocation.student.name} (${allocation.student.email})`],
      ["Property", allocation.bed.room.property.name],
      ["Room & Bed", `Room ${allocation.bed.room.roomNumber}, ${allocation.bed.label}`],
      ["Check-in Date", formatDate(input.checkInDate)],
      ["Room Condition", input.roomCondition],
      ["Deposit Confirmed", input.depositConfirmed ? "Yes" : "No"],
      ["Signed Docs Verified", input.signedDocsVerified ? "Yes" : "No"],
    ],
    inventory: input.inventory,
    notes: input.notes,
  });
  const checkInKey = `inspections/checkin-${checkIn.id}.pdf`;
  await getStorage().put(checkInKey, checkInPdf, "application/pdf");
  await db.document.create({
    data: {
      title: `Check-in Inspection Form (${allocation.student.name})`,
      category: DocumentCategory.CHECK_IN_FORM,
      studentId: allocation.studentId,
      propertyId: allocation.bed.room.propertyId,
      versions: {
        create: {
          version: 1,
          storageKey: checkInKey,
          fileName: `checkin-${checkIn.id.slice(-8)}.pdf`,
          mimeType: "application/pdf",
          sizeBytes: checkInPdf.length,
          sha256: sha256(checkInPdf),
        },
      },
    },
  });

  await notify({
    studentId: allocation.studentId,
    type: "checkin.completed",
    title: "Check-in completed",
    body: "Your room check-in inspection has been recorded. Please review and acknowledge the inventory in your student portal.",
    dedupeKey: `checkin:${checkIn.id}`,
  });

  return checkIn;
}

export async function acknowledgeCheckIn(studentId: string, checkInId: string, note?: string) {
  const checkIn = await db.checkIn.findFirst({ where: { id: checkInId, studentId } });
  if (!checkIn) throw new NotFoundError();
  await db.checkIn.update({
    where: { id: checkInId },
    data: { acknowledgedByStudent: true, acknowledgedAt: new Date(), acknowledgementNote: note },
  });
}

export async function createCheckOut(
  actor: Actor,
  input: {
    allocationId: string;
    checkOutDate: Date;
    roomInspection: string;
    inventoryVerification: InventoryItem[];
    damages?: string;
    damageCost: number;
    cleaningVerified: boolean;
    cleaningNotes?: string;
    depositDeductions: number;
    roomStatusAfter: RoomStatus;
    settlementNotes?: string;
    photoStorageKey?: string;
  },
) {
  assertCan(actor, "checkin.write");
  const allocation = await db.roomAllocation.findFirst({
    where: { AND: [{ id: input.allocationId }, allocationScope(actor)] },
    include: {
      student: { select: { name: true, email: true } },
      bed: { include: { room: { include: { property: { select: { name: true } } } } } },
      agreement: { include: { deposit: true } },
      checkOut: true,
    },
  });
  if (!allocation) throw new NotFoundError();
  if (allocation.checkOut) throw new ConflictError("Check-out has already been recorded for this allocation.");
  if (allocation.status !== "ACTIVE" && allocation.status !== "ENDED") {
    throw new ConflictError("Only active or ended allocations can be checked out.");
  }

  const deposit = allocation.agreement?.deposit;
  const heldAmount = deposit?.amountPaid ?? allocation.agreement?.depositAmount ?? 0;
  if (input.depositDeductions > heldAmount && heldAmount > 0) {
    throw new DomainError("Deductions cannot exceed the held deposit amount.", { depositDeductions: "Exceeds held deposit." });
  }
  const refundAmount = Math.max(heldAmount - input.depositDeductions, 0);

  const checkOut = await db.$transaction(async (tx) => {
    const created = await tx.checkOut.create({
      data: {
        allocationId: allocation.id,
        studentId: allocation.studentId,
        propertyId: allocation.bed.room.propertyId,
        roomId: allocation.bed.roomId,
        bedId: allocation.bedId,
        checkOutDate: input.checkOutDate,
        roomInspection: input.roomInspection,
        inventoryVerification: input.inventoryVerification as unknown as Prisma.InputJsonValue,
        damages: input.damages,
        damageCost: input.damageCost,
        cleaningVerified: input.cleaningVerified,
        cleaningNotes: input.cleaningNotes,
        depositDeductions: input.depositDeductions,
        refundAmount,
        settlementNotes: input.settlementNotes,
        roomStatusAfter: input.roomStatusAfter,
        completedAt: new Date(),
        conductedById: actor.userId,
        ...(input.photoStorageKey ? { photos: { create: { storageKey: input.photoStorageKey, caption: "Check-out inspection" } } } : {}),
      },
    });

    await tx.roomAllocation.update({
      where: { id: allocation.id },
      data: { status: "ENDED", endDate: input.checkOutDate > allocation.startDate ? input.checkOutDate : allocation.endDate },
    });

    if (allocation.agreement) {
      await tx.rentalAgreement.update({ where: { id: allocation.agreement.id }, data: { status: "ENDED" } });
      await tx.rentSchedule.updateMany({ where: { rentalAgreementId: allocation.agreement.id }, data: { isActive: false } });
    }

    if (deposit) {
      const nextStatus: DepositStatus =
        refundAmount === 0 && input.depositDeductions > 0
          ? DepositStatus.FORFEITED
          : input.depositDeductions > 0
            ? DepositStatus.PARTIALLY_REFUNDED
            : DepositStatus.REFUNDED;
      await tx.deposit.update({
        where: { id: deposit.id },
        data: {
          deductions: input.depositDeductions,
          refundedAmount: refundAmount,
          status: nextStatus,
          settledAt: new Date(),
          deductionNotes: input.damages || input.settlementNotes,
        },
      });
    }

    const otherLive = await tx.roomAllocation.count({
      where: { studentId: allocation.studentId, id: { not: allocation.id }, status: { in: ["RESERVED", "ACTIVE"] } },
    });
    if (otherLive === 0) await tx.student.update({ where: { id: allocation.studentId }, data: { status: "FORMER" } });

    // Automatically update room status after checkout and inspection.
    if (input.roomStatusAfter === RoomStatus.MAINTENANCE || input.roomStatusAfter === RoomStatus.UNAVAILABLE) {
      await tx.room.update({ where: { id: allocation.bed.roomId }, data: { status: input.roomStatusAfter } });
    } else {
      await tx.room.update({ where: { id: allocation.bed.roomId }, data: { status: RoomStatus.AVAILABLE } });
      await syncRoomStatusFromAllocations(allocation.bed.roomId, tx);
    }

    await audit(actor, { action: "checkout.completed", entityType: "CheckOut", entityId: created.id, metadata: { refundAmount, deductions: input.depositDeductions } }, tx);
    return created;
  });

  const settings = await getSettings();
  const checkOutPdf = await renderInspectionDocument({
    organization: settings.organizationName,
    heading: "Check-out & Deposit Settlement Statement",
    reference: `CO-${checkOut.id.slice(-8).toUpperCase()}`,
    rows: [
      ["Student", `${allocation.student.name} (${allocation.student.email})`],
      ["Property", allocation.bed.room.property.name],
      ["Room & Bed", `Room ${allocation.bed.room.roomNumber}, ${allocation.bed.label}`],
      ["Check-out Date", formatDate(input.checkOutDate)],
      ["Room Inspection", input.roomInspection],
      ["Cleaning Verified", input.cleaningVerified ? "Verified Satisfactory" : "Not Verified"],
      ["Damages", input.damages || "None reported"],
      ["Deposit Deductions", formatMoney(input.depositDeductions, settings.currency)],
      ["Deposit Refunded", formatMoney(refundAmount, settings.currency)],
      ["Room Status After", titleCase(input.roomStatusAfter)],
    ],
    inventory: input.inventoryVerification,
    notes: [input.cleaningNotes, input.settlementNotes].filter(Boolean).join("\n"),
  });
  const checkOutKey = `inspections/checkout-${checkOut.id}.pdf`;
  await getStorage().put(checkOutKey, checkOutPdf, "application/pdf");
  await db.document.create({
    data: {
      title: `Check-out & Deposit Settlement (${allocation.student.name})`,
      category: DocumentCategory.CHECK_OUT_FORM,
      studentId: allocation.studentId,
      propertyId: allocation.bed.room.propertyId,
      versions: {
        create: {
          version: 1,
          storageKey: checkOutKey,
          fileName: `checkout-${checkOut.id.slice(-8)}.pdf`,
          mimeType: "application/pdf",
          sizeBytes: checkOutPdf.length,
          sha256: sha256(checkOutPdf),
        },
      },
    },
  });

  await notify({
    studentId: allocation.studentId,
    type: "checkout.completed",
    title: "Check-out & deposit settlement completed",
    body: `Your check-out inspection is complete. Deposit refund amount: ${(refundAmount / 100).toFixed(2)}.`,
    dedupeKey: `checkout:${checkOut.id}`,
  });

  return checkOut;
}
