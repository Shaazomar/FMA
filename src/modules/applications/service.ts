import "server-only";
import { audit } from "@/lib/audit";
import { db } from "@/lib/database/client";
import { ConflictError, DomainError, NotFoundError } from "@/lib/errors";
import { contains, enumFilter, type ListParams } from "@/lib/list";
import { emitEvent } from "@/lib/integrations/automation";
import { assertCan, type Actor } from "@/lib/permissions/actor";
import { applicationScope, propertyScope, studentScope } from "@/lib/permissions/scope";
import { notify, notifyManagers } from "@/modules/notifications/service";
import { ApplicationStatus, RoomType, RoleName } from "@/generated/prisma/enums";
import type { Prisma } from "@/generated/prisma/client";

export type ApplicationInput = {
  propertyId?: string;
  preferredRoom?: RoomType;
  moveInDate?: Date;
  moveOutDate?: Date;
  message?: string;
};

const OPEN: ApplicationStatus[] = ["DRAFT", "SUBMITTED", "UNDER_REVIEW", "ADDITIONAL_INFO_REQUIRED"];

async function userIdOfStudent(studentId: string) {
  return (await db.student.findUniqueOrThrow({ where: { id: studentId }, select: { userId: true } })).userId;
}

export async function listApplications(actor: Actor, params: ListParams) {
  assertCan(actor, "applications.read");
  const status = enumFilter(params.filter("status"), ApplicationStatus);
  const propertyId = params.filter("property");
  const where: Prisma.StudentApplicationWhereInput = {
    AND: [
      applicationScope(actor),
      status ? { status } : {},
      propertyId ? { propertyId } : {},
      params.q ? { OR: [{ student: { user: { name: contains(params.q) } } }, { property: { name: contains(params.q) } }] } : {},
    ],
  };
  const [rows, total] = await Promise.all([
    db.studentApplication.findMany({
      where,
      include: { student: { include: { user: { select: { name: true, email: true } } } }, property: { select: { id: true, name: true } } },
      orderBy: params.sort === "moveIn" ? { moveInDate: params.dir } : { createdAt: params.dir },
      skip: params.skip,
      take: params.pageSize,
    }),
    db.studentApplication.count({ where }),
  ]);
  return { rows, total };
}

export async function getApplication(actor: Actor, id: string) {
  assertCan(actor, "applications.read");
  const application = await db.studentApplication.findFirst({
    where: { AND: [{ id }, applicationScope(actor)] },
    include: {
      student: { include: { user: { select: { name: true, email: true, phone: true } }, documents: { where: { deletedAt: null, category: { in: ["STUDENT_ID", "STUDENT_APPLICATION"] } } } } },
      property: true,
      reviewedBy: { select: { name: true } },
      allocations: { orderBy: { createdAt: "desc" } },
    },
  });
  if (!application) throw new NotFoundError();
  return application;
}

async function resolveStudentId(actor: Actor, requested?: string) {
  if (actor.role === RoleName.STUDENT) {
    assertCan(actor, "applications.apply");
    if (!actor.studentId) throw new NotFoundError();
    return actor.studentId;
  }
  assertCan(actor, "applications.review");
  const student = await db.student.findFirst({ where: { AND: [{ id: requested }, studentScope(actor)] } });
  if (!student) throw new DomainError("Choose a student.", { studentId: "Choose a student." });
  return student.id;
}

export async function createApplication(actor: Actor, input: ApplicationInput & { studentId?: string }) {
  const studentId = await resolveStudentId(actor, input.studentId);
  const application = await db.studentApplication.create({ data: { ...input, studentId } });
  await audit(actor, { action: "application.created", entityType: "StudentApplication", entityId: application.id });
  return application;
}

export async function updateApplication(actor: Actor, id: string, input: ApplicationInput) {
  const application = await db.studentApplication.findFirst({ where: { AND: [{ id }, applicationScope(actor)] } });
  if (!application) throw new NotFoundError();
  if (application.status !== "DRAFT" && application.status !== "ADDITIONAL_INFO_REQUIRED") {
    throw new ConflictError("This application can no longer be edited.");
  }
  await db.studentApplication.update({ where: { id }, data: input });
}

export async function submitApplication(actor: Actor, id: string) {
  const application = await db.studentApplication.findFirst({ where: { AND: [{ id }, actor.role === RoleName.STUDENT ? { studentId: actor.studentId ?? "" } : { student: studentScope(actor) }] } });
  if (!application) throw new NotFoundError();
  if (application.status !== "DRAFT" && application.status !== "ADDITIONAL_INFO_REQUIRED") throw new ConflictError("This application has already been submitted.");
  const missing: Record<string, string> = {};
  if (!application.propertyId) missing.propertyId = "Choose a property.";
  if (!application.moveInDate) missing.moveInDate = "Enter a move-in date.";
  if (!application.moveOutDate) missing.moveOutDate = "Enter a move-out date.";
  if (Object.keys(missing).length > 0) throw new DomainError("Complete the application before submitting.", missing);
  if (application.moveOutDate! <= application.moveInDate!) throw new DomainError("Move-out must be after move-in.", { moveOutDate: "Must be after move-in." });
  const duplicate = await db.studentApplication.findFirst({
    where: { id: { not: id }, studentId: application.studentId, propertyId: application.propertyId, status: { in: OPEN.filter((s) => s !== "DRAFT") } },
  });
  if (duplicate) throw new ConflictError("You already have an open application for this property.");

  await db.$transaction([
    db.studentApplication.update({ where: { id }, data: { status: "SUBMITTED", submittedAt: new Date(), infoRequest: null } }),
    db.student.updateMany({ where: { id: application.studentId, status: "REGISTERED" }, data: { status: "APPLICANT" } }),
  ]);
  await audit(actor, { action: "application.submitted", entityType: "StudentApplication", entityId: id });
  await notifyManagers(application.propertyId, {
    type: "application.submitted",
    title: "New accommodation application",
    body: "A student has submitted an application for review.",
    link: `/bo/applications/${id}`,
    dedupeKey: `application-submitted:${id}:${application.updatedAt.getTime()}`,
  });
  await emitEvent("application.submitted", { applicationId: id });
}

const TRANSITIONS: Partial<Record<ApplicationStatus, ApplicationStatus[]>> = {
  UNDER_REVIEW: ["SUBMITTED"],
  ADDITIONAL_INFO_REQUIRED: ["SUBMITTED", "UNDER_REVIEW"],
  APPROVED: ["SUBMITTED", "UNDER_REVIEW"],
  REJECTED: ["SUBMITTED", "UNDER_REVIEW"],
};

const STUDENT_MESSAGE: Partial<Record<ApplicationStatus, [string, string]>> = {
  UNDER_REVIEW: ["Application under review", "Your accommodation application is being reviewed."],
  ADDITIONAL_INFO_REQUIRED: ["More information needed", "We need more information to process your accommodation application."],
  APPROVED: ["Application approved", "Your accommodation application has been approved. We will allocate your room next."],
  REJECTED: ["Application unsuccessful", "Your accommodation application was not successful."],
};

export async function reviewApplication(
  actor: Actor,
  id: string,
  to: "UNDER_REVIEW" | "ADDITIONAL_INFO_REQUIRED" | "APPROVED" | "REJECTED",
  note?: string,
) {
  assertCan(actor, "applications.review");
  const application = await db.studentApplication.findFirst({ where: { AND: [{ id }, applicationScope(actor)] } });
  if (!application) throw new NotFoundError();
  if (to === "ADDITIONAL_INFO_REQUIRED" && !note) throw new DomainError("Say what information is needed.", { note: "Say what information is needed." });

  await db.$transaction(async (tx) => {
    // Conditional on the current status, so two reviewers cannot both decide.
    const { count } = await tx.studentApplication.updateMany({
      where: { id, status: { in: TRANSITIONS[to]! } },
      data: {
        status: to,
        reviewedById: actor.userId,
        ...(to === "ADDITIONAL_INFO_REQUIRED" ? { infoRequest: note } : {}),
        ...(to === "APPROVED" || to === "REJECTED" ? { decidedAt: new Date(), decisionNote: note } : {}),
      },
    });
    if (count === 0) throw new ConflictError("This application has changed. Refresh and try again.");
    if (to === "APPROVED") await tx.student.update({ where: { id: application.studentId }, data: { status: "APPROVED" } });
    await audit(actor, { action: `application.${to.toLowerCase()}`, entityType: "StudentApplication", entityId: id }, tx);
  });

  const [title, body] = STUDENT_MESSAGE[to]!;
  await notify({
    userId: await userIdOfStudent(application.studentId),
    type: `application.${to.toLowerCase()}`,
    title,
    body: note ? `${body}\n\n${note}` : body,
    link: `/student/applications/${id}`,
    dedupeKey: `application:${id}:${to}:${application.updatedAt.getTime()}`,
  });
}

export async function bulkStartReview(actor: Actor, ids: string[]) {
  assertCan(actor, "applications.review");
  let done = 0;
  for (const id of ids) {
    try {
      await reviewApplication(actor, id, "UNDER_REVIEW");
      done++;
    } catch (error) {
      if (!(error instanceof DomainError)) throw error;
    }
  }
  return done;
}

export async function cancelApplication(actor: Actor, id: string) {
  const application = await db.studentApplication.findFirst({ where: { AND: [{ id }, applicationScope(actor)] } });
  if (!application) throw new NotFoundError();
  const { count } = await db.studentApplication.updateMany({ where: { id, status: { in: OPEN } }, data: { status: "CANCELLED" } });
  if (count === 0) throw new ConflictError("This application can no longer be cancelled.");
  await audit(actor, { action: "application.cancelled", entityType: "StudentApplication", entityId: id });
}

// Approved applications not yet allocated, for the allocation form.
export async function allocatableApplications(actor: Actor) {
  assertCan(actor, "allocations.write");
  return db.studentApplication.findMany({
    where: {
      status: "APPROVED",
      property: propertyScope(actor),
      allocations: { none: { status: { in: ["RESERVED", "ACTIVE"] } } },
    },
    include: { student: { include: { user: { select: { name: true } } } }, property: { select: { id: true, name: true } } },
    orderBy: { decidedAt: "asc" },
  });
}
