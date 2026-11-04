import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/database/client";
import { addMonths, dateOnly } from "@/lib/format";
import { parseList } from "@/lib/list";
import { ConflictError } from "@/lib/errors";
import { bulkStartReview, cancelApplication, createApplication, reviewApplication, submitApplication } from "@/modules/applications/service";
import { allocateRoom, cancelAllocation, endAllocation } from "@/modules/allocations/service";
import { availableBeds, createRoom, listProperties, setBedStatus, updateRoom } from "@/modules/properties/service";
import { approvedApplication, makeActor, makeWorld, resetDatabase, term } from "../helpers";

type World = Awaited<ReturnType<typeof makeWorld>>;

describe("application workflow", () => {
  let w: World;
  beforeEach(async () => {
    await resetDatabase();
    w = await makeWorld();
  });

  const draft = () => {
    const { startDate, endDate } = term();
    return createApplication(w.studentA, { propertyId: w.propertyA.id, moveInDate: startDate, moveOutDate: endDate });
  };

  it("goes from draft to approved, notifying each side", async () => {
    const application = await draft();
    await submitApplication(w.studentA, application.id);
    expect(await db.notification.count({ where: { userId: w.staffA.userId, type: "application.submitted", channel: "IN_APP" } })).toBe(1);
    expect(await db.notification.count({ where: { userId: w.staffB.userId } })).toBe(0);
    await reviewApplication(w.staffA, application.id, "UNDER_REVIEW");
    await reviewApplication(w.staffA, application.id, "APPROVED");
    const student = await db.student.findUniqueOrThrow({ where: { id: w.studentA.studentId! } });
    expect(student.status).toBe("APPROVED");
    expect(await db.notification.count({ where: { userId: w.studentA.userId, type: "application.approved", channel: "IN_APP" } })).toBe(1);
  });

  it("requires complete data to submit, and a reason to request information", async () => {
    const empty = await createApplication(w.studentA, {});
    await expect(submitApplication(w.studentA, empty.id)).rejects.toThrow(/Complete/);
    const application = await draft();
    await submitApplication(w.studentA, application.id);
    await expect(reviewApplication(w.staffA, application.id, "ADDITIONAL_INFO_REQUIRED")).rejects.toThrow(/information/);
    await reviewApplication(w.staffA, application.id, "ADDITIONAL_INFO_REQUIRED", "Proof of enrolment please");
    await submitApplication(w.studentA, application.id);
    expect((await db.studentApplication.findUniqueOrThrow({ where: { id: application.id } })).status).toBe("SUBMITTED");
  });

  it("blocks duplicate open applications and illegal transitions", async () => {
    const one = await draft();
    await submitApplication(w.studentA, one.id);
    const two = await draft();
    await expect(submitApplication(w.studentA, two.id)).rejects.toBeInstanceOf(ConflictError);
    await reviewApplication(w.staffA, one.id, "REJECTED", "No availability");
    await expect(reviewApplication(w.staffA, one.id, "APPROVED")).rejects.toBeInstanceOf(ConflictError);
    await expect(cancelApplication(w.studentA, one.id)).rejects.toBeInstanceOf(ConflictError);
  });

  it("lets only one of two concurrent decisions win", async () => {
    const application = await draft();
    await submitApplication(w.studentA, application.id);
    const results = await Promise.allSettled([reviewApplication(w.staffA, application.id, "APPROVED"), reviewApplication(w.admin, application.id, "REJECTED", "no")]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  });

  it("keeps drafts private to the student", async () => {
    const application = await draft();
    await expect(reviewApplication(w.admin, application.id, "APPROVED")).rejects.toThrow(/Not found/);
    expect(await bulkStartReview(w.staffA, [application.id])).toBe(0);
  });
});

describe("room allocation", () => {
  let w: World;
  beforeEach(async () => {
    await resetDatabase();
    w = await makeWorld();
  });

  const bedA = () => w.propertyA.rooms[0].beds[0].id;

  it("reserves a bed and creates an agreement, draft contract and PDF", async () => {
    const application = await approvedApplication(w.studentA.studentId!, w.propertyA.id);
    const { startDate, endDate } = term();
    const allocation = await allocateRoom(w.staffA, { applicationId: application.id, bedId: bedA(), startDate, endDate, depositAmount: 50000 });
    expect(allocation.status).toBe("RESERVED");
    const agreement = await db.rentalAgreement.findUniqueOrThrow({ where: { allocationId: allocation.id }, include: { contracts: { include: { documents: { include: { versions: true } } } } } });
    expect(agreement.monthlyRent).toBe(60000);
    expect(agreement.contracts[0].status).toBe("DRAFT");
    expect(agreement.contracts[0].documents[0].versions[0].mimeType).toBe("application/pdf");
    expect((await db.student.findUniqueOrThrow({ where: { id: w.studentA.studentId! } })).status).toBe("ALLOCATED");
  });

  it("rejects applications that are not approved", async () => {
    const application = await db.studentApplication.create({ data: { studentId: w.studentA.studentId!, propertyId: w.propertyA.id, status: "SUBMITTED" } });
    const { startDate, endDate } = term();
    await expect(allocateRoom(w.staffA, { applicationId: application.id, bedId: bedA(), startDate, endDate, depositAmount: 0 })).rejects.toThrow(/approved/);
  });

  it("prevents double booking when requests race", async () => {
    const students = await Promise.all(Array.from({ length: 6 }, (_, i) => makeActor("STUDENT", `race-${i}`)));
    const applications = await Promise.all(students.map((s) => approvedApplication(s.studentId!, w.propertyA.id)));
    const { startDate, endDate } = term();
    const results = await Promise.allSettled(applications.map((a) => allocateRoom(w.staffA, { applicationId: a.id, bedId: bedA(), startDate, endDate, depositAmount: 0 })));
    const rejected = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    const reasons = rejected.map((r) => String(r.reason?.message).slice(-160).replace(/\s+/g, " ")).join(" | ");
    expect(results.filter((r) => r.status === "fulfilled"), reasons).toHaveLength(1);
    expect(rejected.every((r) => r.reason instanceof ConflictError), reasons).toBe(true);
    expect(await db.roomAllocation.count({ where: { bedId: bedA() } })).toBe(1);
    expect(await db.rentalAgreement.count()).toBe(1);
  });

  it("enforces the rule in the database even if the application layer is bypassed", async () => {
    const { startDate, endDate } = term();
    await db.roomAllocation.create({ data: { studentId: w.studentA.studentId!, bedId: bedA(), startDate, endDate } });
    await expect(db.roomAllocation.create({ data: { studentId: w.studentB.studentId!, bedId: bedA(), startDate, endDate } })).rejects.toThrow();
  });

  it("stops a student holding two overlapping beds", async () => {
    const one = await approvedApplication(w.studentA.studentId!, w.propertyA.id);
    const two = await approvedApplication(w.studentA.studentId!, w.propertyA.id);
    const { startDate, endDate } = term();
    await allocateRoom(w.staffA, { applicationId: one.id, bedId: bedA(), startDate, endDate, depositAmount: 0 });
    await expect(allocateRoom(w.staffA, { applicationId: two.id, bedId: w.propertyA.rooms[0].beds[1].id, startDate, endDate, depositAmount: 0 })).rejects.toThrow(/student already/);
  });

  it("allows consecutive tenancies on the same bed", async () => {
    const { startDate, endDate } = term();
    const first = await approvedApplication(w.studentA.studentId!, w.propertyA.id);
    const second = await approvedApplication(w.studentB.studentId!, w.propertyA.id);
    await allocateRoom(w.staffA, { applicationId: first.id, bedId: bedA(), startDate, endDate, depositAmount: 0 });
    await expect(allocateRoom(w.staffA, { applicationId: second.id, bedId: bedA(), startDate: endDate, endDate: addMonths(endDate, 3), depositAmount: 0 })).resolves.toBeTruthy();
  });

  it("frees the bed when a reservation is cancelled", async () => {
    const { startDate, endDate } = term();
    const first = await approvedApplication(w.studentA.studentId!, w.propertyA.id);
    const allocation = await allocateRoom(w.staffA, { applicationId: first.id, bedId: bedA(), startDate, endDate, depositAmount: 0 });
    await cancelAllocation(w.staffA, allocation.id);
    const second = await approvedApplication(w.studentB.studentId!, w.propertyA.id);
    await expect(allocateRoom(w.staffA, { applicationId: second.id, bedId: bedA(), startDate, endDate, depositAmount: 0 })).resolves.toBeTruthy();
    expect((await db.student.findUniqueOrThrow({ where: { id: w.studentA.studentId! } })).status).toBe("APPROVED");
  });

  it("respects capacity by construction and reports availability", async () => {
    const { startDate, endDate } = term();
    expect((await availableBeds(w.staffA, { start: startDate, end: endDate })).map((b) => b.id)).toHaveLength(2);
    const application = await approvedApplication(w.studentA.studentId!, w.propertyA.id);
    await allocateRoom(w.staffA, { applicationId: application.id, bedId: bedA(), startDate, endDate, depositAmount: 0 });
    expect(await availableBeds(w.staffA, { start: startDate, end: endDate })).toHaveLength(1);
    expect(await availableBeds(w.staffA, { start: endDate, end: addMonths(endDate, 1) })).toHaveLength(2);
    const { rows } = await listProperties(w.staffA, parseList({}, { sortable: [], defaultSort: "createdAt" }));
    expect(rows[0].stats).toMatchObject({ beds: 2, occupied: 1, available: 1, occupancy: 50 });
  });

  it("rejects out-of-service beds and protects beds in use", async () => {
    const { startDate, endDate } = term();
    await setBedStatus(w.staffA, bedA(), "OUT_OF_SERVICE");
    expect(await availableBeds(w.staffA, { start: startDate, end: endDate })).toHaveLength(1);
    const application = await approvedApplication(w.studentA.studentId!, w.propertyA.id);
    await expect(allocateRoom(w.staffA, { applicationId: application.id, bedId: bedA(), startDate, endDate, depositAmount: 0 })).rejects.toThrow(/out of service/);
    await setBedStatus(w.staffA, bedA(), "IN_SERVICE");
    await allocateRoom(w.staffA, { applicationId: application.id, bedId: bedA(), startDate, endDate, depositAmount: 0 });
    await expect(setBedStatus(w.staffA, bedA(), "OUT_OF_SERVICE")).rejects.toThrow(/live allocation/);
  });

  it("keeps capacity and bed rows in step when a room changes", async () => {
    const room = await createRoom(w.staffA, w.propertyA.id, { roomNumber: "900", type: "SHARED", capacity: 3, monthlyRent: 1000, amenities: [] });
    expect(await db.bed.count({ where: { roomId: room.id } })).toBe(3);
    await updateRoom(w.staffA, room.id, { roomNumber: "900", type: "SHARED", capacity: 5, monthlyRent: 1000, amenities: [] });
    expect(await db.bed.count({ where: { roomId: room.id } })).toBe(5);
    await updateRoom(w.staffA, room.id, { roomNumber: "900", type: "SHARED", capacity: 1, monthlyRent: 1000, amenities: [] });
    expect(await db.bed.count({ where: { roomId: room.id } })).toBe(1);
    await expect(createRoom(w.staffA, w.propertyA.id, { roomNumber: "900", type: "SINGLE", capacity: 1, monthlyRent: 1, amenities: [] })).rejects.toThrow(/already exists/);
  });

  it("will not shrink a room below beds with history", async () => {
    const { startDate, endDate } = term();
    const application = await approvedApplication(w.studentA.studentId!, w.propertyA.id);
    await allocateRoom(w.staffA, { applicationId: application.id, bedId: w.propertyA.rooms[0].beds[0].id, startDate, endDate, depositAmount: 0 });
    await expect(updateRoom(w.staffA, w.propertyA.rooms[0].id, { roomNumber: "101", type: "TWIN", capacity: 1, monthlyRent: 1, amenities: [] })).resolves.toBeUndefined();
    expect(await db.bed.count({ where: { roomId: w.propertyA.rooms[0].id } })).toBe(1);
    await db.roomAllocation.updateMany({ data: { status: "ACTIVE" } });
    await expect(endAllocation(w.staffA, (await db.roomAllocation.findFirstOrThrow()).id, dateOnly("2000-01-01"))).rejects.toThrow(/after the start/);
  });
});
