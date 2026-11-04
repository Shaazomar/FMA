// Development seed data only. All people, emails and addresses are fictional.
// Password for every seeded account: DemoPassword123!
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { hash } from "@node-rs/argon2";
import { PrismaClient } from "../src/generated/prisma/client";
import { RoleName } from "../src/generated/prisma/enums";
import { seedPermissions } from "./permissions";

const url = process.env.DATABASE_URL ?? "";
if (process.env.NODE_ENV === "production" || !/localhost|127\.0\.0\.1/.test(url)) {
  throw new Error("Refusing to seed: the seed only runs against a local database.");
}

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

async function main() {
  if (await prisma.user.count()) {
    console.log("Database already has users; only permissions were refreshed.");
    await seedPermissions(prisma);
    return;
  }
  await seedPermissions(prisma);
  const passwordHash = await hash("DemoPassword123!", { algorithm: 2, memoryCost: 19_456, timeCost: 2, parallelism: 1 });
  const roles = Object.fromEntries((await prisma.role.findMany()).map((r) => [r.name, r.id])) as Record<RoleName, string>;
  const user = (email: string, name: string, role: RoleName, phone?: string) =>
    prisma.user.create({ data: { email, name, phone, passwordHash, emailVerifiedAt: new Date(), roles: { create: { roleId: roles[role] } } } });

  await user("admin@example.com", "Amara Okafor", "ADMIN");
  const staff = await user("staff@example.com", "Jonas Weber", "STAFF");
  const staff2 = await user("staff2@example.com", "Lena Fischer", "STAFF");
  const cleaner = await user("cleaner@example.com", "Marta Nowak", "CLEANER");
  const cleaner2 = await user("cleaner2@example.com", "Ivan Petrov", "CLEANER");

  const landlordUser = await user("landlord@example.com", "Helga Brandt", "LANDLORD");
  const landlordUser2 = await user("landlord2@example.com", "Tobias Klein", "LANDLORD");
  const landlord = await prisma.landlord.create({
    data: { userId: landlordUser.id, contactName: "Helga Brandt", companyName: "Brandt Immobilien GmbH", email: landlordUser.email, phone: "+49 30 5550100", city: "Berlin", country: "Germany" },
  });
  const landlord2 = await prisma.landlord.create({
    data: { userId: landlordUser2.id, contactName: "Tobias Klein", email: landlordUser2.email, phone: "+49 89 5550101", city: "Munich", country: "Germany" },
  });

  const amenities = ["Wi-Fi", "Laundry room", "Bike storage", "Shared kitchen"];
  const propertySeeds = [
    { name: "Spree Campus House", type: "RESIDENCE_HALL", addressLine1: "Uferstrasse 12", city: "Berlin", postcode: "10557", landlordId: landlord.id, staffId: staff.id, floors: [["101", "SINGLE", 1, 62000], ["102", "SINGLE", 1, 62000], ["103", "TWIN", 2, 48000], ["201", "ENSUITE", 1, 74000], ["202", "ENSUITE", 1, 74000], ["203", "TWIN", 2, 48000]] },
    { name: "Mitte Student Flats", type: "SHARED_FLAT", addressLine1: "Linienstrasse 88", city: "Berlin", postcode: "10119", landlordId: landlord.id, staffId: staff.id, floors: [["A1", "SHARED", 3, 41000], ["A2", "SHARED", 3, 41000], ["B1", "DOUBLE", 2, 52000]] },
    { name: "Isar Residence", type: "STUDIO_BUILDING", addressLine1: "Erhardtstrasse 5", city: "Munich", postcode: "80469", landlordId: landlord2.id, staffId: staff2.id, floors: [["S1", "STUDIO", 1, 89000], ["S2", "STUDIO", 1, 89000], ["S3", "STUDIO", 1, 92000]] },
  ] as const;
  const properties = [];
  for (const seed of propertySeeds) {
    properties.push(
      await prisma.property.create({
        data: {
          landlordId: seed.landlordId,
          name: seed.name,
          type: seed.type,
          addressLine1: seed.addressLine1,
          city: seed.city,
          postcode: seed.postcode,
          country: "Germany",
          description: `${seed.name} offers furnished student rooms close to public transport.`,
          amenities,
          staff: { create: { userId: seed.staffId } },
          rooms: {
            create: seed.floors.map(([roomNumber, type, capacity, monthlyRent]) => ({
              roomNumber,
              type,
              capacity,
              monthlyRent,
              amenities: ["Desk", "Wardrobe"],
              beds: { create: Array.from({ length: capacity }, (_, i) => ({ label: `Bed ${i + 1}` })) },
            })),
          },
        },
      }),
    );
  }

  const names = ["Sofia Rossi", "Liam Murphy", "Noah Schmidt", "Aisha Khan", "Mateo Garcia", "Emma Larsen", "Yuki Tanaka", "Omar Haddad", "Chloe Martin", "Lucas Silva", "Priya Nair", "Hannah Vogel"];
  const institutions = ["Humboldt University", "TU Berlin", "LMU Munich", "Freie Universitaet Berlin"];
  const students = [];
  for (const [i, name] of names.entries()) {
    const email = i === 0 ? "student@example.com" : i === 1 ? "student2@example.com" : `${name.split(" ")[0].toLowerCase()}@example.com`;
    const created = await user(email, name, "STUDENT", `+49 151 55500${String(i).padStart(2, "0")}`);
    students.push(
      await prisma.student.create({
        data: {
          userId: created.id,
          institution: institutions[i % institutions.length],
          courseOfStudy: ["Computer Science", "Medicine", "Law", "Economics"][i % 4],
          dateOfBirth: day(`200${i % 6}-0${(i % 8) + 1}-15`),
          nationality: ["Italian", "Irish", "German", "Pakistani"][i % 4],
          city: "Berlin",
          country: "Germany",
          emergencyName: "Parent Contact",
          emergencyPhone: "+49 30 5550199",
          emergencyRelation: "Parent",
        },
      }),
    );
  }

  const now = new Date();
  const monthStart = (offset: number) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset, 1));
  const allBeds = await prisma.bed.findMany({ include: { room: { include: { property: true } } }, orderBy: [{ room: { propertyId: "asc" } }, { room: { roomNumber: "asc" } }, { label: "asc" }] });
  // Every other bed, so each property has tenants and vacancies.
  const beds = allBeds.filter((_, i) => i % 2 === 0);

  let number = 0;
  const seq = async (name: string, prefix: string) => {
    const [{ n }] = await prisma.$queryRawUnsafe<{ n: bigint }[]>(`SELECT nextval('"${name}"') AS n`);
    return `${prefix}-${now.getUTCFullYear()}-${String(n).padStart(6, "0")}`;
  };

  // Eight students are live tenants with several months of billing history.
  for (let i = 0; i < 8; i++) {
    const student = students[i];
    const bed = beds[i];
    const start = monthStart(-5 - (i % 3));
    const end = monthStart(8);
    const application = await prisma.studentApplication.create({
      data: { studentId: student.id, propertyId: bed.room.propertyId, moveInDate: start, moveOutDate: end, status: "APPROVED", submittedAt: start, decidedAt: start, reviewedById: staff.id },
    });
    const allocation = await prisma.roomAllocation.create({
      data: { studentId: student.id, bedId: bed.id, applicationId: application.id, startDate: start, endDate: end, status: "ACTIVE", createdById: staff.id },
    });
    const agreement = await prisma.rentalAgreement.create({
      data: {
        allocationId: allocation.id,
        studentId: student.id,
        propertyId: bed.room.propertyId,
        reference: await seq("agreement_number_seq", "AGR"),
        startDate: start,
        endDate: end,
        monthlyRent: bed.room.monthlyRent,
        depositAmount: bed.room.monthlyRent,
        terms: "Placeholder terms for development.",
        status: "ACTIVE",
      },
    });
    await prisma.contract.create({ data: { rentalAgreementId: agreement.id, studentId: student.id, status: "SIGNED", envelopeId: `seed_env_${i}`, sentAt: start, signedAt: start } });
    const schedule = await prisma.rentSchedule.create({
      data: { rentalAgreementId: agreement.id, studentId: student.id, monthlyAmount: bed.room.monthlyRent, startDate: start, endDate: end },
    });
    await prisma.student.update({ where: { id: student.id }, data: { status: "ACTIVE" } });

    for (let m = start; m <= monthStart(0); m = new Date(Date.UTC(m.getUTCFullYear(), m.getUTCMonth() + 1, 1))) {
      const current = m.getTime() === monthStart(0).getTime();
      const unpaid = current && i % 3 === 0;
      const partial = current && i % 3 === 1;
      const amount = bed.room.monthlyRent;
      const amountPaid = unpaid ? 0 : partial ? Math.floor(amount / 2) : amount;
      const dueDate = m;
      const invoice = await prisma.invoice.create({
        data: {
          number: await seq("invoice_number_seq", "INV"),
          studentId: student.id,
          propertyId: bed.room.propertyId,
          rentScheduleId: schedule.id,
          description: `Rent ${m.toISOString().slice(0, 7)} - ${bed.room.property.name}`,
          periodStart: m,
          periodEnd: new Date(Date.UTC(m.getUTCFullYear(), m.getUTCMonth() + 1, 0)),
          issueDate: new Date(m.getTime() - 7 * 86_400_000),
          dueDate,
          amount,
          amountPaid,
          status: amountPaid >= amount ? "PAID" : "OVERDUE",
        },
      });
      if (amountPaid > 0) {
        await prisma.payment.create({
          data: {
            invoiceId: invoice.id,
            studentId: student.id,
            amount: amountPaid,
            method: number++ % 2 ? "CARD" : "BANK_TRANSFER",
            paidAt: new Date(m.getTime() + (i + 1) * 86_400_000),
            receiptNumber: await seq("receipt_number_seq", "RCT"),
          },
        });
      }
    }
  }

  // Open applications in each state, and an approved student awaiting a room.
  const pending = [
    [students[8], properties[0], "SUBMITTED"],
    [students[9], properties[1], "UNDER_REVIEW"],
    [students[10], properties[2], "ADDITIONAL_INFO_REQUIRED"],
    [students[11], properties[0], "APPROVED"],
  ] as const;
  for (const [student, property, status] of pending) {
    await prisma.studentApplication.create({
      data: {
        studentId: student.id,
        propertyId: property.id,
        preferredRoom: "SINGLE",
        moveInDate: monthStart(1),
        moveOutDate: monthStart(13),
        message: "I am starting my degree next term and would like a quiet room.",
        status,
        submittedAt: new Date(),
        infoRequest: status === "ADDITIONAL_INFO_REQUIRED" ? "Please upload proof of enrolment." : null,
        decidedAt: status === "APPROVED" ? new Date() : null,
      },
    });
    await prisma.student.update({ where: { id: student.id }, data: { status: status === "APPROVED" ? "APPROVED" : "APPLICANT" } });
  }

  const checklist = ["Floor cleaned", "Bathroom cleaned", "Dust removed", "Windows cleaned", "Bins emptied", "Furniture checked"];
  const rooms = await prisma.room.findMany({ take: 6, orderBy: { roomNumber: "asc" } });
  const statuses = ["ASSIGNED", "ACCEPTED", "IN_PROGRESS", "COMPLETED", "COMPLETED", "REQUIRES_ATTENTION"] as const;
  for (const [i, room] of rooms.entries()) {
    await prisma.cleaningTask.create({
      data: {
        propertyId: room.propertyId,
        roomId: room.id,
        assignedToId: i % 4 === 3 ? cleaner2.id : cleaner.id,
        createdById: staff.id,
        title: `Room ${room.roomNumber} turnover clean`,
        instructions: "Use the supplies in the ground-floor cupboard.",
        scheduledFor: new Date(now.getTime() + (i - 2) * 86_400_000),
        status: statuses[i],
        completedAt: statuses[i] === "COMPLETED" ? new Date(now.getTime() - i * 3_600_000) : null,
        problemReport: statuses[i] === "REQUIRES_ATTENTION" ? "Broken window latch." : null,
        checklist: { create: checklist.map((label, position) => ({ label, position, isDone: statuses[i] === "COMPLETED" })) },
      },
    });
  }

  const issues = [
    ["PLUMBING", "Shower drains slowly", "SUBMITTED", "HIGH"],
    ["ELECTRICAL", "Desk lamp socket not working", "ASSIGNED", "MEDIUM"],
    ["INTERNET", "Wi-Fi drops every evening", "IN_PROGRESS", "MEDIUM"],
    ["HEATING", "Radiator stays cold", "WAITING_FOR_PARTS", "URGENT"],
    ["FURNITURE", "Wardrobe door hinge broken", "RESOLVED", "LOW"],
  ] as const;
  for (const [i, [category, title, status, priority]] of issues.entries()) {
    const bed = beds[i];
    const assigned = status !== "SUBMITTED";
    await prisma.maintenanceRequest.create({
      data: {
        propertyId: bed.room.propertyId,
        roomId: bed.roomId,
        studentId: students[i].id,
        reportedById: students[i].userId,
        category,
        title,
        description: `${title}. Noticed this week.`,
        status,
        priority,
        resolvedAt: status === "RESOLVED" ? new Date() : null,
        events: { create: { type: "STATUS_CHANGE", message: "Request submitted" } },
        assignments: assigned ? { create: { technicianName: "Karl Bauer", technicianPhone: "+49 30 5550155" } } : undefined,
      },
    });
  }
  console.log("Seed complete. Sign in with admin@example.com / DemoPassword123!");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
