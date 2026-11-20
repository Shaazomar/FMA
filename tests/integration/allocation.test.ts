import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/database/client";
import { addMonths, dateOnly } from "@/lib/format";
import { parseList } from "@/lib/list";
import { ConflictError } from "@/lib/errors";
import { bulkStartReview, cancelApplication, createApplicationForStudent, reviewApplication, submitPublicApplication } from "@/modules/applications/service";
import { allocateRoom, cancelAllocation, endAllocation } from "@/modules/allocations/service";
import { availableBeds, createRoom, listProperties, setBedStatus, updateRoom } from "@/modules/properties/service";
import { approvedApplication, makeStudent, makeWorld, resetDatabase, term } from "../helpers";

type World = Awaited<ReturnType<typeof makeWorld>>;

describe("application workflow", () => {
  let w: World;
  beforeEach(async () => {
    await resetDatabase();
    w = await makeWorld();
  });

  const submitForA = () => {
    const { startDate, endDate } = term();
    return createApplicationForStudent(w.managerA, {
      studentId: w.studentA.id,
      propertyId: w.propertyA.id,
      moveInDate: startDate,
      moveOutDate: endDate,
    });
  };

  it("goes from submitted to approved, notifying both student and property managers", async () => {
    const application = await submitForA();
    expect(await db.notification.count({ where: { userId: w.managerA.userId, type: "application.submitted", channel: "IN_APP" } })).toBe(1);
    expect(await db.notification.count({ where: { userId: w.managerB.userId } })).toBe(0);

    await reviewApplication(w.managerA, application.id, "UNDER_REVIEW");
    await reviewApplication(w.managerA, application.id, "APPROVED");

    const student = await db.student.findUniqueOrThrow({ where: { id: w.studentA.id } });
    expect(student.status).toBe("APPROVED");
    expect(await db.notification.count({ where: { studentId: w.studentA.id, type: "application.approved", channel: "EMAIL" } })).toBe(1);
  });

  it("requires a reason to request information and blocks invalid transitions", async () => {
    const application = await submitForA();
    await expect(reviewApplication(w.managerA, application.id, "ADDITIONAL_INFO_REQUIRED")).rejects.toThrow(/information/);
    await reviewApplication(w.managerA, application.id, "ADDITIONAL_INFO_REQUIRED", "Proof of enrolment please");

    await reviewApplication(w.managerA, application.id, "REJECTED", "No availability");
    await expect(reviewApplication(w.managerA, application.id, "APPROVED")).rejects.toBeInstanceOf(ConflictError);
    await expect(cancelApplication(w.managerA, application.id)).rejects.toBeInstanceOf(ConflictError);
  });

  it("blocks duplicate open applications for the same student and property", async () => {
    await submitForA();
    await expect(submitForA()).rejects.toBeInstanceOf(ConflictError);
  });

  it("deduplicates student records on public /apply by email and respects concurrent decisions", async () => {
    const { startDate, endDate } = term();
    const fullFields = {
      name: "Public Applicant",
      email: "public.applicant@test.local",
      phone: "+49 170 000001",
      dateOfBirth: dateOnly("2002-05-01"),
      nationality: "German",
      institution: "TU Berlin",
      courseOfStudy: "Computer Science",
      addressLine: "Strasse 1, Berlin",
      emergencyName: "Parent Contact",
      emergencyPhone: "+49 170 999999",
      propertyId: w.propertyA.id,
      preferredLocation: "Berlin",
      budget: 70000,
      expectedDuration: "12 months",
      moveInDate: startDate,
      moveOutDate: endDate,
    };
    const res = await submitPublicApplication(fullFields, null, "1.2.3.4");
    const firstApp = await db.studentApplication.findUniqueOrThrow({ where: { id: res.applicationId } });
    expect(firstApp.status).toBe("SUBMITTED");
    await reviewApplication(w.managerA, firstApp.id, "REJECTED", "Full");

    const second = await submitPublicApplication({ ...fullFields, name: "Public Applicant Updated", phone: "+49 170 000002" }, null, "1.2.3.4");
    const secondApp = await db.studentApplication.findUniqueOrThrow({ where: { id: second.applicationId } });
    expect(secondApp.studentId).toBe(firstApp.studentId);
    expect(await db.student.count({ where: { email: "public.applicant@test.local" } })).toBe(1);

    const results = await Promise.allSettled([
      reviewApplication(w.managerA, secondApp.id, "APPROVED"),
      reviewApplication(w.admin, secondApp.id, "REJECTED", "no"),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await bulkStartReview(w.managerA, [secondApp.id])).toBe(0);
  });
});

describe("room allocation", () => {
  let w: World;
  beforeEach(async () => {
    await resetDatabase();
    w = await makeWorld();
  });

  const bedA = () => w.propertyA.rooms[0].beds[0].id;

  it("reserves a bed, creates an agreement, deposit, draft contract and PDF", async () => {
    const application = await approvedApplication(w.studentA.id, w.propertyA.id);
    const { startDate, endDate } = term();
    const allocation = await allocateRoom(w.managerA, { applicationId: application.id, bedId: bedA(), startDate, endDate, depositAmount: 50000 });
    expect(allocation.status).toBe("RESERVED");
    const agreement = await db.rentalAgreement.findUniqueOrThrow({
      where: { allocationId: allocation.id },
      include: { deposit: true, contracts: { include: { documents: { include: { versions: true } } } } },
    });
    expect(agreement.monthlyRent).toBe(60000);
    expect(agreement.deposit?.amount).toBe(50000);
    expect(agreement.contracts[0].status).toBe("DRAFT");
    expect(agreement.contracts[0].documents[0].versions[0].mimeType).toBe("application/pdf");
    expect((await db.student.findUniqueOrThrow({ where: { id: w.studentA.id } })).status).toBe("ALLOCATED");
  });

  it("rejects applications that are not approved", async () => {
    const application = await db.studentApplication.create({ data: { studentId: w.studentA.id, propertyId: w.propertyA.id, status: "SUBMITTED" } });
    const { startDate, endDate } = term();
    await expect(allocateRoom(w.managerA, { applicationId: application.id, bedId: bedA(), startDate, endDate, depositAmount: 0 })).rejects.toThrow(/approved/);
  });

  it("prevents double booking when requests race", async () => {
    const students = await Promise.all(Array.from({ length: 6 }, (_, i) => makeStudent(`race-${i}`)));
    const applications = await Promise.all(students.map((s) => approvedApplication(s.id, w.propertyA.id)));
    const { startDate, endDate } = term();
    const results = await Promise.allSettled(applications.map((a) => allocateRoom(w.managerA, { applicationId: a.id, bedId: bedA(), startDate, endDate, depositAmount: 0 })));
    const rejected = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    const reasons = rejected.map((r) => String(r.reason?.message).slice(-160).replace(/\s+/g, " ")).join(" | ");
    expect(results.filter((r) => r.status === "fulfilled"), reasons).toHaveLength(1);
    expect(rejected.every((r) => r.reason instanceof ConflictError), reasons).toBe(true);
    expect(await db.roomAllocation.count({ where: { bedId: bedA() } })).toBe(1);
    expect(await db.rentalAgreement.count()).toBe(1);
  });

  it("enforces the rule in the database even if the application layer is bypassed", async () => {
    const { startDate, endDate } = term();
    await db.roomAllocation.create({ data: { studentId: w.studentA.id, bedId: bedA(), startDate, endDate } });
    await expect(db.roomAllocation.create({ data: { studentId: w.studentB.id, bedId: bedA(), startDate, endDate } })).rejects.toThrow();
  });

  it("stops a student holding two overlapping beds", async () => {
    const one = await approvedApplication(w.studentA.id, w.propertyA.id);
    const two = await approvedApplication(w.studentA.id, w.propertyA.id);
    const { startDate, endDate } = term();
    await allocateRoom(w.managerA, { applicationId: one.id, bedId: bedA(), startDate, endDate, depositAmount: 0 });
    await expect(allocateRoom(w.managerA, { applicationId: two.id, bedId: w.propertyA.rooms[0].beds[1].id, startDate, endDate, depositAmount: 0 })).rejects.toThrow(/student already/);
  });

  it("allows consecutive tenancies on the same bed", async () => {
    const { startDate, endDate } = term();
    const first = await approvedApplication(w.studentA.id, w.propertyA.id);
    const second = await approvedApplication(w.studentB.id, w.propertyA.id);
    await allocateRoom(w.managerA, { applicationId: first.id, bedId: bedA(), startDate, endDate, depositAmount: 0 });
    await expect(allocateRoom(w.managerA, { applicationId: second.id, bedId: bedA(), startDate: endDate, endDate: addMonths(endDate, 3), depositAmount: 0 })).resolves.toBeTruthy();
  });

  it("frees the bed when a reservation is cancelled", async () => {
    const { startDate, endDate } = term();
    const first = await approvedApplication(w.studentA.id, w.propertyA.id);
    const allocation = await allocateRoom(w.managerA, { applicationId: first.id, bedId: bedA(), startDate, endDate, depositAmount: 0 });
    await cancelAllocation(w.managerA, allocation.id);
    const second = await approvedApplication(w.studentB.id, w.propertyA.id);
    await expect(allocateRoom(w.managerA, { applicationId: second.id, bedId: bedA(), startDate, endDate, depositAmount: 0 })).resolves.toBeTruthy();
    expect((await db.student.findUniqueOrThrow({ where: { id: w.studentA.id } })).status).toBe("APPROVED");
  });

  it("respects capacity by construction and reports availability", async () => {
    const { startDate, endDate } = term();
    expect((await availableBeds(w.managerA, { start: startDate, end: endDate })).map((b) => b.id)).toHaveLength(2);
    const application = await approvedApplication(w.studentA.id, w.propertyA.id);
    await allocateRoom(w.managerA, { applicationId: application.id, bedId: bedA(), startDate, endDate, depositAmount: 0 });
    expect(await availableBeds(w.managerA, { start: startDate, end: endDate })).toHaveLength(1);
    expect(await availableBeds(w.managerA, { start: endDate, end: addMonths(endDate, 1) })).toHaveLength(2);
    const { rows } = await listProperties(w.managerA, parseList({}, { sortable: [], defaultSort: "createdAt" }));
    expect(rows[0].stats).toMatchObject({ beds: 2, occupied: 1, available: 1, occupancy: 50 });
  });

  it("rejects out-of-service beds and protects beds in use", async () => {
    const { startDate, endDate } = term();
    await setBedStatus(w.managerA, bedA(), "OUT_OF_SERVICE");
    expect(await availableBeds(w.managerA, { start: startDate, end: endDate })).toHaveLength(1);
    const application = await approvedApplication(w.studentA.id, w.propertyA.id);
    await expect(allocateRoom(w.managerA, { applicationId: application.id, bedId: bedA(), startDate, endDate, depositAmount: 0 })).rejects.toThrow(/out of service/);
    await setBedStatus(w.managerA, bedA(), "IN_SERVICE");
    await allocateRoom(w.managerA, { applicationId: application.id, bedId: bedA(), startDate, endDate, depositAmount: 0 });
    await expect(setBedStatus(w.managerA, bedA(), "OUT_OF_SERVICE")).rejects.toThrow(/live allocation/);
  });

  it("keeps capacity and bed rows in step when a room changes", async () => {
    const room = await createRoom(w.managerA, w.propertyA.id, { roomNumber: "900", type: "SHARED", capacity: 3, monthlyRent: 1000, amenities: [] });
    expect(await db.bed.count({ where: { roomId: room.id } })).toBe(3);
    await updateRoom(w.managerA, room.id, { roomNumber: "900", type: "SHARED", capacity: 5, monthlyRent: 1000, amenities: [] });
    expect(await db.bed.count({ where: { roomId: room.id } })).toBe(5);
    await updateRoom(w.managerA, room.id, { roomNumber: "900", type: "SHARED", capacity: 1, monthlyRent: 1000, amenities: [] });
    expect(await db.bed.count({ where: { roomId: room.id } })).toBe(1);
    await expect(createRoom(w.managerA, w.propertyA.id, { roomNumber: "900", type: "SINGLE", capacity: 1, monthlyRent: 1, amenities: [] })).rejects.toThrow(/already exists/);
  });

  it("will not shrink a room below beds with history", async () => {
    const { startDate, endDate } = term();
    const application = await approvedApplication(w.studentA.id, w.propertyA.id);
    await allocateRoom(w.managerA, { applicationId: application.id, bedId: w.propertyA.rooms[0].beds[0].id, startDate, endDate, depositAmount: 0 });
    await expect(updateRoom(w.managerA, w.propertyA.rooms[0].id, { roomNumber: "101", type: "TWIN", capacity: 1, monthlyRent: 1, amenities: [] })).resolves.toBeUndefined();
    expect(await db.bed.count({ where: { roomId: w.propertyA.rooms[0].id } })).toBe(1);
    await db.roomAllocation.updateMany({ data: { status: "ACTIVE" } });
    await expect(endAllocation(w.managerA, (await db.roomAllocation.findFirstOrThrow()).id, dateOnly("2000-01-01"))).rejects.toThrow(/after the start/);
  });
});
