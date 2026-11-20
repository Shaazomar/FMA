import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/database/client";
import { addDays, todayIn } from "@/lib/format";
import { parseList } from "@/lib/list";
import { can } from "@/lib/permissions/actor";
import { ForbiddenError, NotFoundError } from "@/lib/errors";
import { allocateRoom } from "@/modules/allocations/service";
import { createCustomContract, getContract, listContracts } from "@/modules/contracts/service";
import { createDocument, documentDownloadUrl, listDocuments, photoUrl, portalDocumentDownloadUrl, portalPhotoUrl } from "@/modules/documents/service";
import { getLandlord, listLandlords } from "@/modules/landlords/service";
import { addMaintenanceNote, createStudentPortalMaintenance, getMaintenance, studentPortalMaintenanceList } from "@/modules/maintenance/service";
import { getProperty, listedPropertyOptions, updateProperty } from "@/modules/properties/service";
import { generateInvoices, getInvoice, recordManualPayment, refundPayment } from "@/modules/rent/service";
import { backOfficeDashboard, landlordPortalData, runReport } from "@/modules/reports/service";
import { getStudent } from "@/modules/students/service";
import { createUser, listUsers, setManagerPermissions, setRolePermissions } from "@/modules/users/service";
import { getStorage } from "@/lib/integrations/storage";
import { approvedApplication, makeWorld, resetDatabase, term } from "../helpers";

const params = (raw = {}) => parseList(raw, { sortable: [], defaultSort: "createdAt" });
type World = Awaited<ReturnType<typeof makeWorld>>;

const upload = async () => {
  const key = `test/${Math.random()}.pdf`;
  await getStorage().put(key, Buffer.from("%PDF-1.4"), "application/pdf");
  return { storageKey: key, fileName: "file.pdf", mimeType: "application/pdf", sizeBytes: 8, sha256: "x" };
};

async function tenancy(w: World) {
  const a = await approvedApplication(w.studentA.id, w.propertyA.id);
  const { startDate, endDate } = term();
  const allocation = await allocateRoom(w.managerA, { applicationId: a.id, bedId: w.propertyA.rooms[0].beds[0].id, startDate, endDate, depositAmount: 0 });
  const agreement = await db.rentalAgreement.findUniqueOrThrow({ where: { allocationId: allocation.id } });
  const invoice = await db.invoice.create({
    data: {
      number: `T-${Math.random()}`,
      studentId: w.studentA.id,
      propertyId: w.propertyA.id,
      description: "Rent",
      periodStart: startDate,
      periodEnd: startDate,
      issueDate: startDate,
      dueDate: addDays(startDate, 28),
      amount: 60000,
    },
  });
  return { allocation, agreement, invoice };
}

describe("authorization", () => {
  let w: World;
  beforeEach(async () => {
    await resetDatabase();
    w = await makeWorld();
  });

  describe("manager scoping & two-role enforcement", () => {
    it("cannot read or write properties outside their assignment", async () => {
      await expect(getProperty(w.managerB, w.propertyA.id)).rejects.toBeInstanceOf(NotFoundError);
      await expect(
        updateProperty(w.managerB, w.propertyA.id, {
          landlordId: w.landlordA.id,
          name: "Hacked",
          type: "HOUSE",
          addressLine1: "x",
          city: "x",
          postcode: "x",
          country: "x",
          amenities: [],
          isListed: true,
        }),
      ).rejects.toBeInstanceOf(NotFoundError);
    });

    it("cannot allocate into another property or read out-of-scope tenants/invoices", async () => {
      const { invoice } = await tenancy(w);
      await expect(getStudent(w.managerB, w.studentA.id)).rejects.toBeInstanceOf(NotFoundError);
      await expect(getInvoice(w.managerB, invoice.id)).rejects.toBeInstanceOf(NotFoundError);
      await expect(getLandlord(w.managerB, w.landlordA.id)).rejects.toBeInstanceOf(NotFoundError);

      const application = await approvedApplication(w.studentB.id, w.propertyA.id);
      const { startDate, endDate } = term();
      await expect(
        allocateRoom(w.managerB, { applicationId: application.id, bedId: w.propertyA.rooms[0].beds[0].id, startDate, endDate, depositAmount: 0 }),
      ).rejects.toThrow(/approved/);

      const a = await backOfficeDashboard(w.managerA, { from: startDate, to: endDate });
      const b = await backOfficeDashboard(w.managerB, { from: startDate, to: endDate });
      expect(a.kpis.outstanding).toBe(60000);
      expect(b.kpis.outstanding).toBe(0);
      expect(b.kpis.properties).toBe(1);
    });

    it("restricts admin-only actions (users, role permissions, landlords.create, refunds)", async () => {
      await expect(listUsers(w.managerA, params())).rejects.toBeInstanceOf(ForbiddenError);
      await expect(createUser(w.managerA, { name: "x", email: "x@test.local", role: "ADMIN" })).rejects.toBeInstanceOf(ForbiddenError);
      await expect(setRolePermissions(w.managerA, "MANAGER", [])).rejects.toBeInstanceOf(ForbiddenError);
      await expect(refundPayment(w.managerA, "any")).rejects.toBeInstanceOf(ForbiddenError);
      expect(can(w.admin, "audit.read")).toBe(true);
      expect(can(w.managerA, "settings.manage")).toBe(false);
    });

    it("lets admin list landlords and configure per-manager permission overrides", async () => {
      const { rows } = await listLandlords(w.admin, params());
      expect(rows).toHaveLength(2);
      const { invoice } = await tenancy(w);

      // Revoke rent.write from managerA specifically via ManagerPermissions, while managerB keeps role default.
      const managerRole = await db.role.findUniqueOrThrow({ where: { name: "MANAGER" }, include: { permissions: { include: { permission: true } } } });
      const withoutRentWrite = managerRole.permissions.filter((p) => p.permission.key !== "rent.write").map((p) => p.permissionId);
      await setManagerPermissions(w.admin, w.managerA.userId, withoutRentWrite);

      const { loadActor } = await import("@/lib/auth/actor");
      const reloadedA = (await loadActor(w.managerA.userId))!;
      const reloadedB = (await loadActor(w.managerB.userId))!;
      expect(can(reloadedA, "rent.write")).toBe(false);
      expect(can(reloadedB, "rent.write")).toBe(true);

      await expect(
        recordManualPayment(reloadedA, { invoiceId: invoice.id, amount: 1000, method: "CASH", paidAt: new Date() }),
      ).rejects.toBeInstanceOf(ForbiddenError);
    });

    it("supports role permission updates from the database", async () => {
      const role = await db.role.findUniqueOrThrow({ where: { name: "MANAGER" }, include: { permissions: true } });
      await setRolePermissions(w.admin, "MANAGER", []);
      const { loadActor } = await import("@/lib/auth/actor");
      expect(can((await loadActor(w.managerA.userId))!, "students.read")).toBe(false);
      // Put the grants back for later tests.
      await setRolePermissions(w.admin, "MANAGER", role.permissions.map((p) => p.permissionId));
    });
  });

  describe("portal & landlord isolation", () => {
    it("isolates landlord portal financial, property, contract and document data strictly", async () => {
      await tenancy(w);
      await createCustomContract(w.admin, {
        type: "LANDLORD_AGREEMENT",
        title: "Landlord Mandate",
        landlordId: w.landlordA.id,
        propertyId: w.propertyA.id,
      });

      const portalA = await landlordPortalData(w.landlordA.id);
      const portalB = await landlordPortalData(w.landlordB.id);
      expect(portalA.properties.map((p) => p.id)).toEqual([w.propertyA.id]);
      expect(portalA.outstanding).toBe(60000);
      expect(portalB.outstanding).toBe(0);
      expect(portalB.contracts).toHaveLength(0);

      // Student IDs never leak into landlord portal documents, and portal downloads block cross-landlord docs.
      const studentIdDoc = await createDocument(w.managerA, { title: "Passport", category: "STUDENT_ID", studentId: w.studentA.id, propertyId: w.propertyA.id }, await upload());
      const propDoc = await createDocument(w.managerA, { title: "Deed", category: "PROPERTY", propertyId: w.propertyA.id }, await upload());
      const refreshedA = await landlordPortalData(w.landlordA.id);
      expect(refreshedA.documents.map((d) => d.id)).toContain(propDoc.id);
      expect(refreshedA.documents.map((d) => d.id)).not.toContain(studentIdDoc.id);
      await expect(portalDocumentDownloadUrl({ landlordId: w.landlordA.id }, studentIdDoc.id)).rejects.toBeInstanceOf(NotFoundError);
      await expect(portalDocumentDownloadUrl({ landlordId: w.landlordB.id }, propDoc.id)).rejects.toBeInstanceOf(NotFoundError);
      await expect(portalDocumentDownloadUrl({ landlordId: w.landlordA.id }, propDoc.id)).resolves.toContain("sig=");
    });

    it("hides internal maintenance notes and isolates student documents/maintenance", async () => {
      await tenancy(w);
      const { generateAccessLink } = await import("@/modules/access/service");
      const link = await generateAccessLink(w.managerA, { subjectType: "STUDENT", subjectId: w.studentA.id, sendEmail: false });
      const request = await createStudentPortalMaintenance(w.studentA.id, link.id, w.studentA.email, {
        category: "PLUMBING",
        priority: "MEDIUM",
        title: "Leak",
        description: "Under sink",
      });
      await addMaintenanceNote(w.managerA, request.id, "internal only", true);
      await addMaintenanceNote(w.managerA, request.id, "plumber coming tomorrow", false);

      const seenByStudent = await studentPortalMaintenanceList(w.studentA.id);
      expect(seenByStudent[0].events.map((e) => e.message)).toContain("plumber coming tomorrow");
      expect(seenByStudent[0].events.map((e) => e.message)).not.toContain("internal only");
      expect(await studentPortalMaintenanceList(w.studentB.id)).toHaveLength(0);
      await expect(getMaintenance(w.managerB, request.id)).rejects.toBeInstanceOf(NotFoundError);
    });

    it("isolates student portal document downloads and photos", async () => {
      const docA = await createDocument(w.managerA, { title: "ID", category: "STUDENT_ID", studentId: w.studentA.id }, await upload());
      await expect(portalDocumentDownloadUrl({ studentId: w.studentA.id }, docA.id)).resolves.toContain("sig=");
      await expect(portalDocumentDownloadUrl({ studentId: w.studentB.id }, docA.id)).rejects.toBeInstanceOf(NotFoundError);

      const image = await db.propertyImage.create({ data: { propertyId: w.propertyA.id, storageKey: "p/a.png" } });
      await expect(photoUrl(w.managerA, "property", image.id)).resolves.toContain("sig=");
      await expect(photoUrl(w.managerB, "property", image.id)).rejects.toBeInstanceOf(NotFoundError);
      await expect(portalPhotoUrl({ landlordId: w.landlordA.id }, "property", image.id)).resolves.toContain("sig=");
      await expect(portalPhotoUrl({ landlordId: w.landlordB.id }, "property", image.id)).rejects.toBeInstanceOf(NotFoundError);
    });

    it("hides soft-deleted documents and checks staff property scope", async () => {
      await expect(createDocument(w.managerB, { title: "x", category: "PROPERTY", propertyId: w.propertyA.id }, await upload())).rejects.toBeInstanceOf(NotFoundError);
      const doc = await createDocument(w.managerA, { title: "x", category: "PROPERTY", propertyId: w.propertyA.id }, await upload());
      await db.document.update({ where: { id: doc.id }, data: { deletedAt: new Date() } });
      await expect(documentDownloadUrl(w.admin, doc.id)).rejects.toBeInstanceOf(NotFoundError);
      expect((await listDocuments(w.managerA, params())).rows).toHaveLength(0);
    });

    it("sees no occupant PII when reading public listings", async () => {
      await tenancy(w);
      const listings = await listedPropertyOptions();
      expect(JSON.stringify(listings)).not.toContain(w.studentA.id);
      expect(JSON.stringify(listings)).not.toContain(w.studentA.name);
      expect(listings.find((p) => p.id === w.propertyA.id)).toBeTruthy();
    });

    it("generates nothing without an active schedule and scopes financial reports", async () => {
      expect((await generateInvoices(todayIn("Europe/Berlin"))).created).toBe(0);
      await tenancy(w);
      const { startDate, endDate } = term();
      await expect(runReport(w.managerB, "occupancy", { from: startDate, to: endDate, propertyId: w.propertyA.id })).rejects.toBeInstanceOf(NotFoundError);
      const report = await runReport(w.managerA, "occupancy", { from: startDate, to: endDate });
      expect(report.rows.length).toBeGreaterThanOrEqual(1);
      await expect(getContract(w.managerB, "non-existent")).rejects.toBeInstanceOf(NotFoundError);
      expect((await listContracts(w.managerB, params())).rows).toHaveLength(0);
    });
  });
});
