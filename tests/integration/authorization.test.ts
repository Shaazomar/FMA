import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/database/client";
import { addDays, todayIn } from "@/lib/format";
import { parseList } from "@/lib/list";
import { can } from "@/lib/permissions/actor";
import { ForbiddenError, NotFoundError } from "@/lib/errors";
import { allocateRoom } from "@/modules/allocations/service";
import { createApplication } from "@/modules/applications/service";
import { getContract, listContracts, studentAgreement } from "@/modules/contracts/service";
import { addDocumentVersion, createDocument, deleteDocument, documentDownloadUrl, listDocuments, photoUrl } from "@/modules/documents/service";
import { getLandlord, listLandlords } from "@/modules/landlords/service";
import { getMaintenance, createMaintenance, addMaintenanceNote } from "@/modules/maintenance/service";
import { getListedProperty, getProperty, listProperties, updateProperty } from "@/modules/properties/service";
import { getInvoice, listInvoices, startCheckout, generateInvoices, refundPayment } from "@/modules/rent/service";
import { backOfficeDashboard, landlordDashboard, runReport } from "@/modules/reports/service";
import { getStudent, listStudents, updateStudent } from "@/modules/students/service";
import { createUser, listUsers, setRolePermissions } from "@/modules/users/service";
import { getStorage } from "@/lib/integrations/storage";
import { approvedApplication, makeActor, makeWorld, resetDatabase, term } from "../helpers";

const params = (raw = {}) => parseList(raw, { sortable: [], defaultSort: "createdAt" });
type World = Awaited<ReturnType<typeof makeWorld>>;

const upload = async () => {
  const key = `test/${Math.random()}.pdf`;
  await getStorage().put(key, Buffer.from("%PDF-1.4"), "application/pdf");
  return { storageKey: key, fileName: "file.pdf", mimeType: "application/pdf", sizeBytes: 8, sha256: "x" };
};

async function tenancy(w: World) {
  const a = await approvedApplication(w.studentA.studentId!, w.propertyA.id);
  const { startDate, endDate } = term();
  const allocation = await allocateRoom(w.staffA, { applicationId: a.id, bedId: w.propertyA.rooms[0].beds[0].id, startDate, endDate, depositAmount: 0 });
  const agreement = await db.rentalAgreement.findUniqueOrThrow({ where: { allocationId: allocation.id } });
  const invoice = await db.invoice.create({
    data: { number: `T-${Math.random()}`, studentId: w.studentA.studentId!, propertyId: w.propertyA.id, description: "Rent", periodStart: startDate, periodEnd: startDate, issueDate: startDate, dueDate: addDays(startDate, 28), amount: 60000 },
  });
  return { allocation, agreement, invoice };
}

describe("authorization", () => {
  let w: World;
  beforeEach(async () => {
    await resetDatabase();
    w = await makeWorld();
  });

  describe("landlord data isolation", () => {
    it("lists and opens only owned properties", async () => {
      const { rows } = await listProperties(w.landlordA, params());
      expect(rows.map((p) => p.id)).toEqual([w.propertyA.id]);
      await expect(getProperty(w.landlordA, w.propertyB.id)).rejects.toBeInstanceOf(NotFoundError);
    });

    it("cannot see another landlord's profile or list landlords", async () => {
      await expect(getLandlord(w.landlordA, w.landlordB.landlordId!)).rejects.toThrow();
      await expect(listLandlords(w.landlordA, params())).rejects.toBeInstanceOf(ForbiddenError);
    });

    it("sees invoices only in aggregate, with no permission to student records", async () => {
      await tenancy(w);
      expect(can(w.landlordA, "students.read")).toBe(false);
      expect(can(w.landlordA, "rent.read")).toBe(false);
      await expect(listStudents(w.landlordA, params())).rejects.toBeInstanceOf(ForbiddenError);
      await expect(listInvoices(w.landlordA, params())).rejects.toBeInstanceOf(ForbiddenError);
      const dashboard = await landlordDashboard(w.landlordA);
      expect(dashboard.outstanding).toBe(60000);
      expect((await landlordDashboard(w.landlordB)).outstanding).toBe(0);
    });

    it("masks student identity in agreements", async () => {
      const { agreement } = await tenancy(w);
      const { rows } = await listContracts(w.landlordA, params());
      expect(rows[0].agreement.id).toBe(agreement.id);
      expect(rows[0].student.user.name).toBe("Tenant (private)");
      expect(JSON.stringify(rows)).not.toContain("student-a");
      expect((await listContracts(w.landlordB, params())).rows).toHaveLength(0);
      await expect(getContract(w.landlordB, rows[0].id)).rejects.toBeInstanceOf(NotFoundError);
    });

    it("gets no student names from any permitted report", async () => {
      await tenancy(w);
      const { startDate, endDate } = term();
      for (const key of ["occupancy", "property-performance", "revenue", "outstanding", "landlord-summary", "maintenance"]) {
        const report = await runReport(w.landlordA, key, { from: startDate, to: endDate });
        expect(JSON.stringify(report)).not.toContain("student-a");
      }
      await expect(runReport(w.landlordA, "registrations", { from: startDate, to: endDate })).rejects.toBeInstanceOf(ForbiddenError);
      await expect(runReport(w.landlordA, "occupancy", { from: startDate, to: endDate, propertyId: w.propertyB.id })).rejects.toBeInstanceOf(NotFoundError);
    });

    it("does not see student ID files on their own property", async () => {
      await createDocument(w.staffA, { title: "Passport", category: "STUDENT_ID", propertyId: w.propertyA.id }, await upload());
      const doc = await createDocument(w.staffA, { title: "Deed", category: "PROPERTY", propertyId: w.propertyA.id }, await upload());
      const { rows } = await listDocuments(w.landlordA, params());
      expect(rows.map((r) => r.id)).toEqual([doc.id]);
    });

    it("hides reporter identity and internal notes on maintenance", async () => {
      const { allocation } = await tenancy(w);
      expect(allocation).toBeTruthy();
      const request = await createMaintenance(w.studentA, { category: "PLUMBING", title: "Leak", description: "Leak" });
      await addMaintenanceNote(w.staffA, request.id, "internal only", true);
      const seen = await getMaintenance(w.landlordA, request.id);
      expect(seen.student).toBeNull();
      expect(JSON.stringify(seen)).not.toContain("student-a");
      expect(JSON.stringify(seen)).not.toContain(w.studentA.userId);
      expect(seen.events.some((e) => e.isInternal)).toBe(false);
      await expect(getMaintenance(w.landlordB, request.id)).rejects.toBeInstanceOf(NotFoundError);
    });
  });

  describe("staff scoping", () => {
    it("cannot read or write properties outside their assignment", async () => {
      await expect(getProperty(w.staffB, w.propertyA.id)).rejects.toBeInstanceOf(NotFoundError);
      await expect(
        updateProperty(w.staffB, w.propertyA.id, { landlordId: w.landlordA.landlordId!, name: "Hacked", type: "HOUSE", addressLine1: "x", city: "x", postcode: "x", country: "x", amenities: [], isListed: true }),
      ).rejects.toBeInstanceOf(NotFoundError);
    });

    it("cannot allocate into another property", async () => {
      const application = await approvedApplication(w.studentB.studentId!, w.propertyA.id);
      const { startDate, endDate } = term();
      await expect(allocateRoom(w.staffB, { applicationId: application.id, bedId: w.propertyA.rooms[0].beds[0].id, startDate, endDate, depositAmount: 0 })).rejects.toThrow(/approved/);
      expect(await db.roomAllocation.count()).toBe(0);
    });

    it("cannot open another portfolio's tenant, invoice or dashboard numbers", async () => {
      const { invoice } = await tenancy(w);
      await expect(getStudent(w.staffB, w.studentA.studentId!)).rejects.toBeInstanceOf(NotFoundError);
      await expect(getInvoice(w.staffB, invoice.id)).rejects.toBeInstanceOf(NotFoundError);
      const { startDate, endDate } = term();
      const a = await backOfficeDashboard(w.staffA, { from: startDate, to: endDate });
      const b = await backOfficeDashboard(w.staffB, { from: startDate, to: endDate });
      expect(a.kpis.outstanding).toBe(60000);
      expect(b.kpis.outstanding).toBe(0);
      expect(b.kpis.properties).toBe(1);
    });

    it("cannot refund, manage users or edit roles", async () => {
      await expect(listUsers(w.staffA, params())).rejects.toBeInstanceOf(ForbiddenError);
      await expect(createUser(w.staffA, { name: "x", email: "x@test.local", role: "ADMIN" })).rejects.toBeInstanceOf(ForbiddenError);
      await expect(setRolePermissions(w.staffA, "STAFF", [])).rejects.toBeInstanceOf(ForbiddenError);
      await expect(refundPayment(w.staffA, "any")).rejects.toBeInstanceOf(ForbiddenError);
    });
  });

  describe("student IDOR protection", () => {
    it("cannot reach another student's records", async () => {
      const { invoice } = await tenancy(w);
      await expect(getStudent(w.studentB, w.studentA.studentId!)).rejects.toThrow();
      await expect(updateStudent(w.studentB, w.studentA.studentId!, { city: "Hacked" })).rejects.toThrow();
      await expect(getInvoice(w.studentB, invoice.id)).rejects.toBeInstanceOf(NotFoundError);
      await expect(startCheckout(w.studentB, { invoiceId: invoice.id, amount: 100 })).rejects.toBeInstanceOf(NotFoundError);
      const request = await createMaintenance(w.studentA, { category: "GENERAL", title: "t", description: "d" });
      await expect(getMaintenance(w.studentB, request.id)).rejects.toBeInstanceOf(NotFoundError);
      expect(await studentAgreement(w.studentB)).toBeNull();
    });

    it("sees no occupant data when browsing listings", async () => {
      await tenancy(w);
      const listing = await getListedProperty(w.studentB, w.propertyA.id);
      expect(JSON.stringify(listing)).not.toContain(w.studentA.studentId!);
      expect(listing.rooms[0].available).toBe(1);
    });

    it("sets location from the allocation, so it cannot be spoofed", async () => {
      await tenancy(w);
      const request = await createMaintenance(w.studentA, { category: "GENERAL", title: "t", description: "d", propertyId: w.propertyB.id });
      expect(request.propertyId).toBe(w.propertyA.id);
      await expect(createMaintenance(w.studentB, { category: "GENERAL", title: "t", description: "d" })).rejects.toThrow(/allocation/);
    });
  });

  describe("document permissions", () => {
    it("checks access before issuing a download URL", async () => {
      const own = await createDocument(w.studentA, { title: "ID", category: "STUDENT_ID" }, await upload());
      await expect(documentDownloadUrl(w.studentA, own.id)).resolves.toContain("sig=");
      await expect(documentDownloadUrl(w.studentB, own.id)).rejects.toBeInstanceOf(NotFoundError);
      await expect(documentDownloadUrl(w.landlordA, own.id)).rejects.toBeInstanceOf(NotFoundError);
      await expect(documentDownloadUrl(w.cleaner, own.id)).rejects.toBeInstanceOf(ForbiddenError);
    });

    it("forces student uploads onto the student's own record", async () => {
      const doc = await createDocument(w.studentA, { title: "ID", category: "STUDENT_ID", studentId: w.studentB.studentId!, propertyId: w.propertyB.id }, await upload());
      expect(doc.studentId).toBe(w.studentA.studentId);
      expect(doc.propertyId).toBeNull();
      await expect(createDocument(w.studentA, { title: "Forged", category: "RENTAL_AGREEMENT" }, await upload())).rejects.toBeInstanceOf(ForbiddenError);
    });

    it("stops a student replacing or deleting their signed agreement", async () => {
      const contractDoc = await db.document.create({
        data: { title: "Signed agreement", category: "RENTAL_AGREEMENT", studentId: w.studentA.studentId!, versions: { create: { ...(await upload()), version: 1 } } },
      });
      await expect(addDocumentVersion(w.studentA, contractDoc.id, await upload())).rejects.toBeInstanceOf(ForbiddenError);
      await expect(deleteDocument(w.studentA, contractDoc.id)).rejects.toBeInstanceOf(ForbiddenError);
      expect(await db.documentVersion.count({ where: { documentId: contractDoc.id } })).toBe(1);
    });

    it("stops staff attaching files to out-of-scope records", async () => {
      await expect(createDocument(w.staffB, { title: "x", category: "PROPERTY", propertyId: w.propertyA.id }, await upload())).rejects.toBeInstanceOf(NotFoundError);
    });

    it("hides soft-deleted documents", async () => {
      const doc = await createDocument(w.staffA, { title: "x", category: "PROPERTY", propertyId: w.propertyA.id }, await upload());
      await db.document.update({ where: { id: doc.id }, data: { deletedAt: new Date() } });
      await expect(documentDownloadUrl(w.admin, doc.id)).rejects.toBeInstanceOf(NotFoundError);
    });

    it("scopes photo links to their parent record", async () => {
      const image = await db.propertyImage.create({ data: { propertyId: w.propertyA.id, storageKey: "p/a.png" } });
      await expect(photoUrl(w.staffA, "property", image.id)).resolves.toContain("sig=");
      await expect(photoUrl(w.staffB, "property", image.id)).rejects.toBeInstanceOf(NotFoundError);
      await expect(photoUrl(w.cleaner, "property", image.id)).rejects.toBeInstanceOf(NotFoundError);
    });
  });

  it("gives each role only its matrix permissions", async () => {
    expect(can(w.cleaner, "cleaning.work")).toBe(true);
    expect(can(w.cleaner, "documents.read")).toBe(false);
    expect(can(w.studentA, "payments.pay")).toBe(true);
    expect(can(w.admin, "payments.pay")).toBe(false);
    expect(can(w.admin, "audit.read")).toBe(true);
    expect(can(w.staffA, "settings.manage")).toBe(false);
  });

  it("honours a revoked application permission", async () => {
    const role = await db.role.findUniqueOrThrow({ where: { name: "STUDENT" }, include: { permissions: { include: { permission: true } } } });
    const kept = role.permissions.filter((p) => p.permission.key !== "applications.apply").map((p) => p.permissionId);
    await setRolePermissions(w.admin, "STUDENT", kept);
    const { loadActor } = await import("@/lib/auth/actor");
    await expect(createApplication((await loadActor(w.studentA.userId))!, {})).rejects.toBeInstanceOf(ForbiddenError);
    await setRolePermissions(w.admin, "STUDENT", role.permissions.map((p) => p.permissionId));
  });

  it("reads permission changes from the database", async () => {
    const before = await makeActor("CLEANER");
    expect(can(before, "cleaning.work")).toBe(true);
    const role = await db.role.findUniqueOrThrow({ where: { name: "CLEANER" }, include: { permissions: true } });
    await setRolePermissions(w.admin, "CLEANER", []);
    const { loadActor } = await import("@/lib/auth/actor");
    expect(can((await loadActor(before.userId))!, "cleaning.work")).toBe(false);
    // Roles survive resetDatabase, so put the grants back for later tests.
    await setRolePermissions(w.admin, "CLEANER", role.permissions.map((p) => p.permissionId));
  });

  it("generates nothing without an active schedule", async () => {
    expect((await generateInvoices(todayIn("Europe/Berlin"))).created).toBe(0);
  });
});
