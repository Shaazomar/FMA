import "server-only";
import { audit } from "@/lib/audit";
import { db } from "@/lib/database/client";
import { ConflictError, DomainError, NotFoundError } from "@/lib/errors";
import { addDays, addMonths, formatDateTime } from "@/lib/format";
import { contains, enumFilter, type ListParams } from "@/lib/list";
import { assertCan, type Actor } from "@/lib/permissions/actor";
import { cleaningScheduleScope, cleaningScope, studentScope } from "@/lib/permissions/scope";
import { getSettings } from "@/lib/settings";
import { notify } from "@/modules/notifications/service";
import { assertPropertyAccess } from "@/modules/properties/service";
import { CleaningFrequency, CleaningStatus, PhotoStage } from "@/generated/prisma/enums";
import type { Prisma } from "@/generated/prisma/client";

export type CleaningInput = {
  propertyId: string;
  roomId?: string;
  studentId?: string;
  scheduleId?: string;
  title: string;
  instructions?: string;
  scheduledFor: Date;
  checklist: string[];
};

export type CleaningScheduleInput = {
  propertyId: string;
  roomId?: string;
  studentId?: string;
  title: string;
  instructions?: string;
  frequency: CleaningFrequency;
  nextDueAt: Date;
  checklist: string[];
};

const include = {
  property: { select: { id: true, name: true, addressLine1: true, city: true, postcode: true } },
  room: { select: { id: true, roomNumber: true } },
  student: { select: { id: true, name: true, email: true } },
  verifiedBy: { select: { id: true, name: true } },
  checklist: { orderBy: { position: "asc" as const } },
  photos: { orderBy: { createdAt: "asc" as const } },
} satisfies Prisma.CleaningTaskInclude;

export async function listCleaningTasks(actor: Actor, params: ListParams) {
  assertCan(actor, "cleaning.read");
  const status = enumFilter(params.filter("status"), CleaningStatus);
  const propertyId = params.filter("property");
  const where: Prisma.CleaningTaskWhereInput = {
    AND: [
      cleaningScope(actor),
      status ? { status } : {},
      propertyId ? { propertyId } : {},
      params.q ? { OR: [{ title: contains(params.q) }, { property: { name: contains(params.q) } }, { student: { name: contains(params.q) } }] } : {},
    ],
  };
  const [rows, total] = await Promise.all([
    db.cleaningTask.findMany({ where, include, orderBy: { scheduledFor: params.dir }, skip: params.skip, take: params.pageSize }),
    db.cleaningTask.count({ where }),
  ]);
  return { rows, total };
}

export async function listCleaningSchedules(actor: Actor) {
  assertCan(actor, "cleaning.read");
  return db.cleaningSchedule.findMany({
    where: cleaningScheduleScope(actor),
    include: {
      property: { select: { id: true, name: true } },
      room: { select: { id: true, roomNumber: true } },
      student: { select: { id: true, name: true } },
    },
    orderBy: { nextDueAt: "asc" },
  });
}

export async function getCleaningTask(actor: Actor, id: string) {
  assertCan(actor, "cleaning.read");
  const task = await db.cleaningTask.findFirst({ where: { AND: [{ id }, cleaningScope(actor)] }, include });
  if (!task) throw new NotFoundError();
  return task;
}

async function assertAssignedStudent(actor: Actor, studentId?: string) {
  if (!studentId) return null;
  const student = await db.student.findFirst({ where: { AND: [{ id: studentId }, studentScope(actor)] } });
  if (!student) throw new DomainError("Choose a valid student.", { studentId: "Choose a student." });
  return student;
}

export async function createCleaningSchedule(actor: Actor, input: CleaningScheduleInput) {
  assertCan(actor, "cleaning.manage");
  await assertPropertyAccess(actor, input.propertyId);
  await assertAssignedStudent(actor, input.studentId);
  if (input.roomId) {
    const room = await db.room.findFirst({ where: { id: input.roomId, propertyId: input.propertyId } });
    if (!room) throw new DomainError("That room is not in this property.", { roomId: "Choose a room in this property." });
  }
  const settings = await getSettings();
  const checklist = input.checklist.length > 0 ? input.checklist : settings.cleaningChecklist;
  const schedule = await db.cleaningSchedule.create({
    data: {
      propertyId: input.propertyId,
      roomId: input.roomId || null,
      studentId: input.studentId || null,
      title: input.title,
      instructions: input.instructions,
      frequency: input.frequency,
      nextDueAt: input.nextDueAt,
      checklist,
      createdById: actor.userId,
    },
  });
  await audit(actor, { action: "cleaning_schedule.created", entityType: "CleaningSchedule", entityId: schedule.id });
  // Also create the first scheduled/assigned task immediately so it appears right away.
  await createCleaningTask(actor, {
    scheduleId: schedule.id,
    propertyId: input.propertyId,
    roomId: input.roomId,
    studentId: input.studentId,
    title: input.title,
    instructions: input.instructions,
    scheduledFor: input.nextDueAt,
    checklist,
  });
  return schedule;
}

export async function createCleaningTask(actor: Actor, input: CleaningInput) {
  assertCan(actor, "cleaning.manage");
  const property = await assertPropertyAccess(actor, input.propertyId);
  const student = await assertAssignedStudent(actor, input.studentId);
  if (input.roomId) {
    const room = await db.room.findFirst({ where: { id: input.roomId, propertyId: input.propertyId } });
    if (!room) throw new DomainError("That room is not in this property.", { roomId: "Choose a room in this property." });
  }
  const settings = await getSettings();
  const labels = input.checklist.length > 0 ? input.checklist : settings.cleaningChecklist;
  const status = student ? CleaningStatus.ASSIGNED : CleaningStatus.SCHEDULED;

  const task = await db.cleaningTask.create({
    data: {
      scheduleId: input.scheduleId || null,
      propertyId: input.propertyId,
      roomId: input.roomId || null,
      studentId: student?.id ?? null,
      createdById: actor.userId,
      title: input.title,
      instructions: input.instructions,
      scheduledFor: input.scheduledFor,
      status,
      checklist: { create: labels.map((label, position) => ({ label, position })) },
    },
  });
  await audit(actor, { action: "cleaning.created", entityType: "CleaningTask", entityId: task.id, metadata: { studentId: student?.id, status } });

  if (student) {
    await notify({
      studentId: student.id,
      type: "cleaning.assigned",
      title: "Cleaning schedule assigned",
      body: `${input.title} at ${property.name}, due ${formatDateTime(input.scheduledFor, settings.timeZone)}. View instructions in your student portal.`,
      dedupeKey: `cleaning:${task.id}:${student.id}`,
    });
  }
  return task;
}

export async function assignCleaningStudent(actor: Actor, id: string, studentId: string) {
  assertCan(actor, "cleaning.manage");
  const task = await getCleaningTask(actor, id);
  if (task.status === CleaningStatus.VERIFIED) throw new ConflictError("Verified tasks cannot be reassigned.");
  const student = await assertAssignedStudent(actor, studentId);
  if (!student) throw new DomainError("Choose a student.", { studentId: "Choose a student." });

  await db.cleaningTask.update({
    where: { id },
    data: {
      studentId: student.id,
      status: task.status === CleaningStatus.SCHEDULED ? CleaningStatus.ASSIGNED : task.status,
    },
  });
  await audit(actor, { action: "cleaning.assigned", entityType: "CleaningTask", entityId: id, metadata: { studentId: student.id } });
  await notify({
    studentId: student.id,
    type: "cleaning.assigned",
    title: "Cleaning schedule assigned",
    body: `${task.title} at ${task.property.name}.`,
    dedupeKey: `cleaning:${id}:${student.id}:${task.updatedAt.getTime()}`,
  });
}

export async function verifyCleaningTask(actor: Actor, id: string, outcome: "VERIFIED" | "MISSED", note?: string) {
  assertCan(actor, "cleaning.manage");
  const task = await getCleaningTask(actor, id);
  if (outcome === "VERIFIED" && task.status !== CleaningStatus.COMPLETED && task.status !== CleaningStatus.ASSIGNED) {
    throw new ConflictError("Only assigned or completed tasks can be verified.");
  }
  await db.cleaningTask.update({
    where: { id },
    data: {
      status: outcome,
      verifiedById: actor.userId,
      verifiedAt: new Date(),
      ...(outcome === "VERIFIED" ? { verificationNote: note } : { missedReason: note || "Missed scheduled cleaning" }),
    },
  });
  await audit(actor, { action: `cleaning.${outcome.toLowerCase()}`, entityType: "CleaningTask", entityId: id, metadata: { note } });

  if (task.studentId) {
    await notify({
      studentId: task.studentId,
      type: `cleaning.${outcome.toLowerCase()}`,
      title: outcome === "VERIFIED" ? "Cleaning verified" : "Missed cleaning recorded",
      body: outcome === "VERIFIED"
        ? `Your cleaning task "${task.title}" has been verified.${note ? ` Note: ${note}` : ""}`
        : `Cleaning task "${task.title}" was marked missed.${note ? ` Reason: ${note}` : ""}`,
      dedupeKey: `cleaning-verify:${id}:${outcome}:${task.updatedAt.getTime()}`,
    });
  }
}

export async function addInspectionPhoto(actor: Actor, taskId: string, storageKey: string) {
  assertCan(actor, "cleaning.manage");
  await getCleaningTask(actor, taskId);
  await db.cleaningPhoto.create({ data: { taskId, stage: PhotoStage.INSPECTION, storageKey } });
  await audit(actor, { action: "cleaning.inspection_photo", entityType: "CleaningTask", entityId: taskId });
}

// ------------------------------------------------------------------ Student portal cleaning actions

export async function studentCleaningTasks(studentId: string) {
  return db.cleaningTask.findMany({
    where: { studentId },
    include,
    orderBy: { scheduledFor: "asc" },
    take: 100,
  });
}

export async function toggleStudentChecklistItem(studentId: string, itemId: string, isDone: boolean) {
  const item = await db.cleaningChecklist.findFirst({
    where: { id: itemId, task: { studentId } },
    include: { task: true },
  });
  if (!item) throw new NotFoundError();
  if (item.task.status === CleaningStatus.VERIFIED || item.task.status === CleaningStatus.MISSED) {
    throw new ConflictError("This cleaning task is already closed.");
  }
  await db.cleaningChecklist.update({ where: { id: itemId }, data: { isDone } });
}

export async function addStudentCleaningPhoto(studentId: string, taskId: string, stage: PhotoStage, storageKey: string) {
  const task = await db.cleaningTask.findFirst({ where: { id: taskId, studentId } });
  if (!task) throw new NotFoundError();
  if (task.status === CleaningStatus.VERIFIED) throw new ConflictError("This task is already verified.");
  await db.cleaningPhoto.create({ data: { taskId, stage, storageKey } });
}

export async function completeStudentCleaningTask(studentId: string, taskId: string, note?: string) {
  const task = await db.cleaningTask.findFirst({ where: { id: taskId, studentId }, include: { checklist: true } });
  if (!task) throw new NotFoundError();
  if (task.status === CleaningStatus.VERIFIED) throw new ConflictError("This task is already verified.");
  if (task.checklist.some((c) => !c.isDone)) throw new DomainError("Complete every checklist item first.");

  await db.cleaningTask.update({
    where: { id: taskId },
    data: { status: CleaningStatus.COMPLETED, completedAt: new Date(), completionNote: note },
  });
}

export async function generateDueCleaningTasks(now = new Date()) {
  const schedules = await db.cleaningSchedule.findMany({
    where: { isActive: true, frequency: { not: "ONCE" }, nextDueAt: { lte: now } },
  });
  let created = 0;
  for (const s of schedules) {
    const nextDue =
      s.frequency === "WEEKLY" ? addDays(s.nextDueAt, 7) : s.frequency === "BIWEEKLY" ? addDays(s.nextDueAt, 14) : addMonths(s.nextDueAt, 1);
    await db.$transaction([
      db.cleaningTask.create({
        data: {
          scheduleId: s.id,
          propertyId: s.propertyId,
          roomId: s.roomId,
          studentId: s.studentId,
          title: s.title,
          instructions: s.instructions,
          scheduledFor: s.nextDueAt,
          status: s.studentId ? CleaningStatus.ASSIGNED : CleaningStatus.SCHEDULED,
          checklist: { create: s.checklist.map((label, position) => ({ label, position })) },
        },
      }),
      db.cleaningSchedule.update({ where: { id: s.id }, data: { nextDueAt: nextDue } }),
    ]);
    created++;
  }
  return { created };
}
