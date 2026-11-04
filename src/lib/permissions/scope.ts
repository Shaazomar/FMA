import type { Prisma } from "@/generated/prisma/client";
import { RoleName } from "@/generated/prisma/enums";
import type { Actor } from "./actor";

// Record-level access. Every list and lookup composes one of these filters, so
// an out-of-scope record behaves exactly like one that does not exist.
const NONE = "__no_access__";

export function propertyScope(actor: Actor): Prisma.PropertyWhereInput {
  switch (actor.role) {
    case RoleName.ADMIN:
      return {};
    case RoleName.STAFF:
      return { staff: { some: { userId: actor.userId } } };
    case RoleName.LANDLORD:
      return { landlordId: actor.landlordId ?? NONE };
    default:
      return { id: NONE };
  }
}

export function studentScope(actor: Actor): Prisma.StudentWhereInput {
  switch (actor.role) {
    case RoleName.ADMIN:
      return {};
    case RoleName.STAFF: {
      const property = propertyScope(actor);
      return {
        OR: [
          { applications: { some: { property } } },
          { allocations: { some: { bed: { room: { property } } } } },
          // Newly registered students have no property link yet. Staff must
          // still reach them to start intake.
          { applications: { none: {} }, allocations: { none: {} } },
        ],
      };
    }
    case RoleName.STUDENT:
      return { id: actor.studentId ?? NONE };
    default:
      return { id: NONE };
  }
}

export function applicationScope(actor: Actor): Prisma.StudentApplicationWhereInput {
  switch (actor.role) {
    case RoleName.ADMIN:
      return { NOT: { status: "DRAFT" } };
    case RoleName.STAFF:
      return { NOT: { status: "DRAFT" }, property: propertyScope(actor) };
    case RoleName.STUDENT:
      return { studentId: actor.studentId ?? NONE };
    default:
      return { id: NONE };
  }
}

export function allocationScope(actor: Actor): Prisma.RoomAllocationWhereInput {
  if (actor.role === RoleName.STUDENT) return { studentId: actor.studentId ?? NONE };
  return { bed: { room: { property: propertyScope(actor) } } };
}

export function agreementScope(actor: Actor): Prisma.RentalAgreementWhereInput {
  if (actor.role === RoleName.STUDENT) return { studentId: actor.studentId ?? NONE };
  return { property: propertyScope(actor) };
}

export function invoiceScope(actor: Actor): Prisma.InvoiceWhereInput {
  if (actor.role === RoleName.STUDENT) return { studentId: actor.studentId ?? NONE };
  return { property: propertyScope(actor) };
}

export function cleaningScope(actor: Actor): Prisma.CleaningTaskWhereInput {
  if (actor.role === RoleName.CLEANER) return { assignedToId: actor.userId };
  return { property: propertyScope(actor) };
}

export function maintenanceScope(actor: Actor): Prisma.MaintenanceRequestWhereInput {
  if (actor.role === RoleName.STUDENT) return { studentId: actor.studentId ?? NONE };
  return { property: propertyScope(actor) };
}

export function landlordScope(actor: Actor): Prisma.LandlordWhereInput {
  switch (actor.role) {
    case RoleName.ADMIN:
      return {};
    case RoleName.STAFF:
      return { properties: { some: propertyScope(actor) } };
    case RoleName.LANDLORD:
      return { id: actor.landlordId ?? NONE };
    default:
      return { id: NONE };
  }
}
