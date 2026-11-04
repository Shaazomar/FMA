import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/database/client";
import { deliverNotifications, notify } from "@/modules/notifications/service";
import { advanceTask, addCleaningPhoto, cleanerTasks, completeTask, createCleaningTask, getCleaningTask, reassignCleaningTask, reportProblem, setChecklistItem } from "@/modules/cleaning/service";
import { addMaintenanceNote, addMaintenancePhoto, assignTechnician, createMaintenance, getMaintenance, setMaintenancePriority, updateMaintenanceStatus } from "@/modules/maintenance/service";
import { allocateRoom } from "@/modules/allocations/service";
import { NotFoundError } from "@/lib/errors";
import { sniffFile } from "@/lib/integrations/storage";
import { storeUpload } from "@/lib/uploads";
import { csvCell } from "@/modules/reports/service";
import { approvedApplication, makeActor, makeWorld, resetDatabase, term } from "../helpers";

type World = Awaited<ReturnType<typeof makeWorld>>;

describe("cleaning workflow", () => {
  let w: World;
  beforeEach(async () => {
    await resetDatabase();
    w = await makeWorld();
  });

  const task = () =>
    createCleaningTask(w.staffA, { propertyId: w.propertyA.id, roomId: w.propertyA.rooms[0].id, assignedToId: w.cleaner.userId, title: "Clean", scheduledFor: new Date(), checklist: [] });

  it("runs from assignment to completion with evidence", async () => {
    const created = await task();
    expect(await db.notification.count({ where: { userId: w.cleaner.userId, type: "cleaning.assigned", channel: "IN_APP" } })).toBe(1);
    const items = await db.cleaningChecklist.findMany({ where: { taskId: created.id } });
    expect(items.map((i) => i.label)).toContain("Bins emptied");

    await advanceTask(w.cleaner, created.id, "accept");
    await advanceTask(w.cleaner, created.id, "start");
    await expect(completeTask(w.cleaner, created.id)).rejects.toThrow(/checklist/);
    for (const item of items) await setChecklistItem(w.cleaner, item.id, true);
    await expect(completeTask(w.cleaner, created.id)).rejects.toThrow(/photo/);
    await addCleaningPhoto(w.cleaner, created.id, "BEFORE", "c/before.png");
    await expect(completeTask(w.cleaner, created.id)).rejects.toThrow(/after photo/);
    await addCleaningPhoto(w.cleaner, created.id, "AFTER", "c/after.png");
    await completeTask(w.cleaner, created.id, "All done");

    const done = await getCleaningTask(w.staffA, created.id);
    expect(done).toMatchObject({ status: "COMPLETED", completionNote: "All done" });
    expect(await cleanerTasks(w.cleaner, false)).toHaveLength(0);
    expect(await cleanerTasks(w.cleaner, true)).toHaveLength(1);
  });

  it("restricts cleaners to assigned tasks", async () => {
    const created = await task();
    const other = await makeActor("CLEANER", "other");
    await expect(getCleaningTask(other, created.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(advanceTask(other, created.id, "accept")).rejects.toBeInstanceOf(NotFoundError);
    await expect(getCleaningTask(w.staffB, created.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(createCleaningTask(w.staffB, { propertyId: w.propertyA.id, assignedToId: w.cleaner.userId, title: "x", scheduledFor: new Date(), checklist: [] })).rejects.toBeInstanceOf(NotFoundError);
  });

  it("rejects invalid assignments and transitions", async () => {
    await expect(createCleaningTask(w.staffA, { propertyId: w.propertyA.id, assignedToId: w.staffA.userId, title: "x", scheduledFor: new Date(), checklist: [] })).rejects.toThrow(/cleaner/);
    await expect(createCleaningTask(w.staffA, { propertyId: w.propertyA.id, roomId: w.propertyB.rooms[0].id, assignedToId: w.cleaner.userId, title: "x", scheduledFor: new Date(), checklist: [] })).rejects.toThrow(/room/);
    const created = await task();
    await expect(advanceTask(w.cleaner, created.id, "start")).rejects.toThrow(/changed/);
  });

  it("escalates problems and rejection to staff, and allows reassigning", async () => {
    const created = await task();
    await advanceTask(w.cleaner, created.id, "accept");
    await reportProblem(w.cleaner, created.id, "Broken latch");
    expect((await getCleaningTask(w.staffA, created.id)).status).toBe("REQUIRES_ATTENTION");
    expect(await db.notification.count({ where: { userId: w.staffA.userId, type: "cleaning.problem", channel: "IN_APP" } })).toBe(1);
    const second = await task();
    await advanceTask(w.cleaner, second.id, "reject");
    const other = await makeActor("CLEANER", "other");
    await reassignCleaningTask(w.staffA, second.id, other.userId);
    expect((await getCleaningTask(other, second.id)).status).toBe("ASSIGNED");
  });
});

describe("maintenance workflow", () => {
  let w: World;
  beforeEach(async () => {
    await resetDatabase();
    w = await makeWorld();
    const application = await approvedApplication(w.studentA.studentId!, w.propertyA.id);
    const { startDate, endDate } = term();
    await allocateRoom(w.staffA, { applicationId: application.id, bedId: w.propertyA.rooms[0].beds[0].id, startDate, endDate, depositAmount: 0 });
  });

  it("runs from report to resolution, notifying both sides", async () => {
    const request = await createMaintenance(w.studentA, { category: "PLUMBING", title: "Leak", description: "Under sink" });
    expect(await db.notification.count({ where: { userId: w.staffA.userId, type: "maintenance.created", channel: "IN_APP" } })).toBe(1);
    await updateMaintenanceStatus(w.staffA, request.id, "UNDER_REVIEW");
    await setMaintenancePriority(w.staffA, request.id, "HIGH");
    await expect(updateMaintenanceStatus(w.staffA, request.id, "ASSIGNED")).rejects.toThrow(/technician/);
    await assignTechnician(w.staffA, request.id, { technicianName: "Karl", technicianPhone: "+49" });
    await updateMaintenanceStatus(w.staffA, request.id, "IN_PROGRESS");
    await expect(updateMaintenanceStatus(w.staffA, request.id, "RESOLVED")).rejects.toThrow(/completion photo/);
    await addMaintenancePhoto(w.staffA, request.id, "COMPLETION", "m/after.png");
    await updateMaintenanceStatus(w.staffA, request.id, "RESOLVED");
    await updateMaintenanceStatus(w.staffA, request.id, "CLOSED");
    const final = await getMaintenance(w.studentA, request.id);
    expect(final.status).toBe("CLOSED");
    expect(final.resolvedAt).toBeTruthy();
    expect(final.events.length).toBeGreaterThan(4);
    expect(await db.notification.count({ where: { userId: w.studentA.userId, type: "maintenance.updated", channel: "IN_APP" } })).toBeGreaterThanOrEqual(4);
  });

  it("rejects illegal status changes", async () => {
    const request = await createMaintenance(w.studentA, { category: "GENERAL", title: "t", description: "d" });
    await expect(updateMaintenanceStatus(w.staffA, request.id, "CLOSED")).rejects.toThrow(/Cannot move/);
  });

  it("hides internal notes from students but not staff", async () => {
    const request = await createMaintenance(w.studentA, { category: "GENERAL", title: "t", description: "d" });
    await addMaintenanceNote(w.staffA, request.id, "secret note", true);
    await addMaintenanceNote(w.staffA, request.id, "public note", false);
    expect((await getMaintenance(w.studentA, request.id)).events.map((e) => e.message)).not.toContain("secret note");
    expect((await getMaintenance(w.studentA, request.id)).events.map((e) => e.message)).toContain("public note");
    expect((await getMaintenance(w.staffA, request.id)).events.map((e) => e.message)).toContain("secret note");
  });

  it("does not let a student manage a request or add completion evidence", async () => {
    const request = await createMaintenance(w.studentA, { category: "GENERAL", title: "t", description: "d" });
    await expect(updateMaintenanceStatus(w.studentA, request.id, "UNDER_REVIEW")).rejects.toThrow(/permission/);
    await expect(addMaintenancePhoto(w.studentA, request.id, "COMPLETION", "x.png")).rejects.toThrow(/permission/);
    await expect(addMaintenancePhoto(w.studentA, request.id, "REPORTED", "x.png")).resolves.toBeUndefined();
  });
});

describe("notifications", () => {
  beforeEach(resetDatabase);

  it("deduplicates and honours WhatsApp opt-in", async () => {
    const student = await makeActor("STUDENT");
    await db.user.update({ where: { id: student.userId }, data: { phone: "+491510000", whatsappOptIn: false } });
    const notice = { userId: student.userId, type: "t", title: "T", body: "B", dedupeKey: "k1" };
    await notify(notice);
    await notify(notice);
    expect(await db.notification.count()).toBe(2);
    await db.user.update({ where: { id: student.userId }, data: { whatsappOptIn: true } });
    await notify({ ...notice, dedupeKey: "k2" });
    expect(await db.notification.count({ where: { channel: "WHATSAPP" } })).toBe(1);
    expect(await db.notification.count({ where: { status: "SENT" } })).toBe(5);
  });

  it("never delivers one message twice when runs overlap", async () => {
    const student = await makeActor("STUDENT");
    await db.notification.createMany({
      data: Array.from({ length: 5 }, (_, i) => ({ userId: student.userId, channel: "EMAIL" as const, type: "t", title: "T", body: "B", dedupeKey: `x${i}` })),
    });
    const results = await Promise.all([deliverNotifications(), deliverNotifications(), deliverNotifications()]);
    expect(results.reduce((s, r) => s + r.sent, 0)).toBe(5);
  });
});

describe("upload validation", () => {
  beforeEach(resetDatabase);

  it("detects type from content, not the claimed name", async () => {
    const student = await makeActor("STUDENT");
    expect(sniffFile(new Uint8Array(Buffer.from("%PDF-1.7 hello")))?.type).toBe("application/pdf");
    const html = new File(["<script>alert(1)</script>"], "invoice.pdf", { type: "application/pdf" });
    await expect(storeUpload(html, "x", ["application/pdf"], student.userId)).rejects.toThrow(/not allowed/);
    const big = new File([new Uint8Array(5 * 1024 * 1024)], "big.pdf");
    await expect(storeUpload(big, "x", ["application/pdf"], student.userId)).rejects.toThrow(/4 MB/);
    await expect(storeUpload(null, "x", ["application/pdf"], student.userId)).rejects.toThrow(/Choose/);
    const pdf = new File(["%PDF-1.7 hello"], "../../etc/passwd.pdf");
    const stored = await storeUpload(pdf, "x", ["application/pdf"], student.userId);
    expect(stored.storageKey).toMatch(/^x\/[0-9a-f-]+\.pdf$/);
  });
});

it("neutralises spreadsheet formulas in CSV exports", () => {
  expect(csvCell("=HYPERLINK(1)")).toBe(`"'=HYPERLINK(1)"`);
  expect(csvCell("+49 151")).toBe(`"'+49 151"`);
  expect(csvCell('say "hi"')).toBe(`"say ""hi"""`);
  expect(csvCell(12)).toBe('"12"');
});
