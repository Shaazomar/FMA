import "server-only";
import { randomUUID } from "node:crypto";
import { audit } from "@/lib/audit";
import { sha256 } from "@/lib/auth/crypto";
import { db } from "@/lib/database/client";
import { ConflictError, DomainError, NotFoundError } from "@/lib/errors";
import { addDays, formatDate, formatMoney, todayIn } from "@/lib/format";
import { emitEvent } from "@/lib/integrations/automation";
import { getStorage } from "@/lib/integrations/storage";
import { contains, enumFilter, type ListParams } from "@/lib/list";
import { logger } from "@/lib/logger";
import { assertCan, type Actor } from "@/lib/permissions/actor";
import { contractScope } from "@/lib/permissions/scope";
import { appendSignatureCertificate, renderAgreement } from "@/lib/pdf";
import { getSettings } from "@/lib/settings";
import { verifyAndConsumePortalCode } from "@/modules/access/service";
import { notify, notifyManagers } from "@/modules/notifications/service";
import { nextNumber } from "@/modules/rent/numbering";
import { generateInvoices } from "@/modules/rent/service";
import { ContractStatus, ContractType, DocumentCategory, SignerType } from "@/generated/prisma/enums";
import type { Prisma } from "@/generated/prisma/client";

const contractInclude = {
  agreement: {
    include: {
      property: { select: { id: true, name: true, addressLine1: true, city: true, postcode: true } },
      allocation: { include: { bed: { include: { room: true } } } },
    },
  },
  student: true,
  landlord: true,
  property: { select: { id: true, name: true, addressLine1: true, city: true, postcode: true } },
  template: true,
  documents: { where: { deletedAt: null }, orderBy: { createdAt: "desc" as const } },
  signatures: { orderBy: { createdAt: "desc" as const } },
} satisfies Prisma.ContractInclude;

export async function listContracts(actor: Actor, params: ListParams) {
  assertCan(actor, "agreements.read");
  const status = enumFilter(params.filter("status"), ContractStatus);
  const where: Prisma.ContractWhereInput = {
    AND: [
      contractScope(actor),
      status ? { status } : {},
      params.q
        ? {
            OR: [
              { reference: contains(params.q) },
              { title: contains(params.q) },
              { agreement: { reference: contains(params.q) } },
              { student: { name: contains(params.q) } },
              { landlord: { contactName: contains(params.q) } },
            ],
          }
        : {},
    ],
  };
  const [rows, total] = await Promise.all([
    db.contract.findMany({ where, include: contractInclude, orderBy: { createdAt: "desc" }, skip: params.skip, take: params.pageSize }),
    db.contract.count({ where }),
  ]);
  return { rows, total };
}

export async function getContract(actor: Actor, id: string) {
  assertCan(actor, "agreements.read");
  const contract = await db.contract.findFirst({ where: { AND: [{ id }, contractScope(actor)] }, include: contractInclude });
  if (!contract) throw new NotFoundError();
  return contract;
}

function interpolateTemplate(text: string, vars: Record<string, string>) {
  return text.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key: string) => vars[key] ?? vars[key.toLowerCase()] ?? "");
}

async function renderContractPdf(contractId: string) {
  const contract = await db.contract.findUniqueOrThrow({ where: { id: contractId }, include: contractInclude });
  const settings = await getSettings();
  const ref = contract.reference ?? contract.agreement?.reference ?? contract.id.slice(-8).toUpperCase();
  const property = contract.agreement?.property ?? contract.property;

  const vars: Record<string, string> = {
    organization: settings.organizationName,
    reference: ref,
    student_name: contract.student?.name ?? "",
    student_email: contract.student?.email ?? "",
    landlord_name: contract.landlord?.companyName ?? contract.landlord?.contactName ?? "",
    landlord_email: contract.landlord?.email ?? "",
    property_name: property?.name ?? "",
    property_address: property ? `${property.addressLine1}, ${property.postcode} ${property.city}` : "",
    room: contract.agreement ? `Room ${contract.agreement.allocation.bed.room.roomNumber}` : "",
    bed: contract.agreement?.allocation.bed.label ?? "",
    start_date: contract.agreement ? formatDate(contract.agreement.startDate) : "",
    end_date: contract.agreement ? formatDate(contract.agreement.endDate) : "",
    monthly_rent: contract.agreement ? formatMoney(contract.agreement.monthlyRent, contract.agreement.currency) : "",
    deposit: contract.agreement ? formatMoney(contract.agreement.depositAmount, contract.agreement.currency) : "",
  };

  let templatePdf: Uint8Array | undefined;
  if (contract.template?.storageKey) {
    templatePdf = await getStorage().get(contract.template.storageKey).catch(() => undefined);
  }

  const rawTerms = contract.terms ?? contract.template?.bodyText ?? contract.agreement?.terms ?? settings.agreementTerms;
  const terms = interpolateTemplate(rawTerms, vars);

  const parties: [string, string][] = [];
  if (contract.student) {
    parties.push(["Student", contract.student.name], ["Student Email", contract.student.email]);
  }
  if (contract.landlord) {
    parties.push(["Landlord", contract.landlord.companyName ?? contract.landlord.contactName], ["Landlord Email", contract.landlord.email]);
  }
  if (property) {
    parties.push(["Property", property.name], ["Address", `${property.addressLine1}, ${property.postcode} ${property.city}`]);
  }
  if (contract.agreement) {
    parties.push(
      ["Room & Bed", `Room ${contract.agreement.allocation.bed.room.roomNumber}, ${contract.agreement.allocation.bed.label}`],
      ["Term", `${formatDate(contract.agreement.startDate)} to ${formatDate(contract.agreement.endDate)}`],
      ["Monthly Rent", formatMoney(contract.agreement.monthlyRent, contract.agreement.currency)],
      ["Security Deposit", formatMoney(contract.agreement.depositAmount, contract.agreement.currency)],
    );
  }

  const pdf = await renderAgreement({
    organization: settings.organizationName,
    title: contract.title,
    reference: ref,
    parties,
    terms,
    templatePdf,
    valuesMap: vars,
  });

  return { contract, pdf };
}

async function storeVersion(input: {
  documentId?: string;
  title: string;
  category: DocumentCategory;
  contractId: string;
  studentId?: string | null;
  landlordId?: string | null;
  propertyId?: string | null;
  storageKey: string;
  fileName: string;
  pdf: Uint8Array;
}) {
  await getStorage().put(input.storageKey, input.pdf, "application/pdf");
  const version = {
    storageKey: input.storageKey,
    fileName: input.fileName,
    mimeType: "application/pdf",
    sizeBytes: input.pdf.length,
    sha256: sha256(input.pdf),
  };
  if (input.documentId) {
    const document = await db.document.update({ where: { id: input.documentId }, data: { currentVersion: { increment: 1 }, title: input.title } });
    await db.documentVersion.create({ data: { ...version, documentId: document.id, version: document.currentVersion } });
    return { document, sha256: version.sha256 };
  }
  const document = await db.document.create({
    data: {
      title: input.title,
      category: input.category,
      contractId: input.contractId,
      studentId: input.studentId ?? undefined,
      landlordId: input.landlordId ?? undefined,
      propertyId: input.propertyId ?? undefined,
      versions: { create: { ...version, version: 1 } },
    },
  });
  return { document, sha256: version.sha256 };
}

function categoryForContract(type: ContractType): DocumentCategory {
  if (type === ContractType.LANDLORD_AGREEMENT) return DocumentCategory.LANDLORD_AGREEMENT;
  if (type === ContractType.CHECK_IN_FORM) return DocumentCategory.CHECK_IN_FORM;
  if (type === ContractType.CHECK_OUT_FORM) return DocumentCategory.CHECK_OUT_FORM;
  if (type === ContractType.OTHER) return DocumentCategory.OTHER;
  return DocumentCategory.RENTAL_AGREEMENT;
}

export async function generateContractDocument(contractId: string) {
  const { contract, pdf } = await renderContractPdf(contractId);
  const ref = contract.reference ?? contract.agreement?.reference ?? contract.id.slice(-8);
  return storeVersion({
    title: `${contract.title} (${ref})`,
    category: categoryForContract(contract.type),
    contractId,
    studentId: contract.studentId,
    landlordId: contract.landlordId,
    propertyId: contract.propertyId ?? contract.agreement?.propertyId,
    storageKey: `contracts/${contractId}/draft-${Date.now()}.pdf`,
    fileName: `${ref}.pdf`,
    pdf,
  });
}

export async function createCustomContract(
  actor: Actor,
  input: {
    type: ContractType;
    title: string;
    templateId?: string;
    studentId?: string;
    landlordId?: string;
    propertyId?: string;
    terms?: string;
  },
) {
  assertCan(actor, "contracts.write");
  if (!input.studentId && !input.landlordId) {
    throw new DomainError("Choose a student or landlord recipient.");
  }
  const settings = await getSettings();
  const reference = await nextNumber("contract");
  const defaultTerms =
    input.type === ContractType.LANDLORD_AGREEMENT ? settings.landlordAgreementTerms : settings.agreementTerms;

  const contract = await db.contract.create({
    data: {
      reference,
      type: input.type,
      title: input.title,
      templateId: input.templateId || null,
      studentId: input.studentId || null,
      landlordId: input.landlordId || null,
      propertyId: input.propertyId || null,
      terms: input.terms || defaultTerms,
      status: "DRAFT",
    },
  });
  await generateContractDocument(contract.id);
  await audit(actor, { action: "contract.created", entityType: "Contract", entityId: contract.id, metadata: { type: input.type } });
  return contract;
}

export async function sendContract(actor: Actor, id: string) {
  assertCan(actor, "contracts.write");
  const existing = await getContract(actor, id);
  const settings = await getSettings();
  const signerType = existing.landlordId && !existing.studentId ? SignerType.LANDLORD : SignerType.STUDENT;
  const signerName = existing.student?.name ?? existing.landlord?.contactName ?? "Recipient";
  const signerEmail = existing.student?.email ?? existing.landlord?.email;
  if (!signerEmail) throw new DomainError("Recipient has no email address.");

  const { count } = await db.contract.updateMany({
    where: { id, status: "DRAFT" },
    data: { status: "SENT", sentAt: new Date(), expiresAt: addDays(new Date(), settings.contractExpiryDays), envelopeId: `internal_${randomUUID()}` },
  });
  if (count === 0) throw new ConflictError("This agreement has already been sent.");

  const doc = existing.documents[0] ?? (await generateContractDocument(id)).document;
  await db.signature.create({
    data: {
      contractId: id,
      documentId: doc.id,
      signerType,
      studentId: existing.studentId,
      landlordId: existing.landlordId,
      signerName,
      signerEmail,
      status: "PENDING",
    },
  });

  if (existing.agreement?.allocation.applicationId) {
    await db.studentApplication.update({ where: { id: existing.agreement.allocation.applicationId }, data: { status: "AGREEMENT_SENT" } });
  }

  await audit(actor, { action: "contract.sent", entityType: "Contract", entityId: id });
  await notify({
    ...(existing.studentId ? { studentId: existing.studentId } : { landlordId: existing.landlordId! }),
    type: "contract.sent",
    title: `${existing.title} is ready to sign`,
    body: "Please open your personal secure portal link, verify your identity, and sign the agreement.",
    dedupeKey: `contract-sent:${id}`,
  });
}

export async function cancelContract(actor: Actor, id: string) {
  assertCan(actor, "contracts.write");
  const contract = await getContract(actor, id);
  if (contract.status === "SIGNED" || contract.status === "CANCELLED") throw new ConflictError("This contract can no longer be cancelled.");
  await db.$transaction([
    db.contract.update({ where: { id }, data: { status: "CANCELLED" } }),
    db.signature.updateMany({ where: { contractId: id, status: "PENDING" }, data: { status: "DECLINED" } }),
  ]);
  await audit(actor, { action: "contract.cancelled", entityType: "Contract", entityId: id });
}

export async function reissueContract(actor: Actor, id: string) {
  assertCan(actor, "contracts.write");
  const contract = await getContract(actor, id);
  if (contract.status !== "CANCELLED" && contract.status !== "EXPIRED") throw new ConflictError("Cancel this contract before reissuing it.");
  const reference = await nextNumber("contract");
  const fresh = await db.contract.create({
    data: {
      reference,
      type: contract.type,
      title: contract.title,
      rentalAgreementId: contract.rentalAgreementId,
      studentId: contract.studentId,
      landlordId: contract.landlordId,
      propertyId: contract.propertyId,
      templateId: contract.templateId,
      terms: contract.terms,
    },
  });
  await generateContractDocument(fresh.id);
  await audit(actor, { action: "contract.reissued", entityType: "Contract", entityId: fresh.id });
  return fresh;
}

// ------------------------------------------------------------------ Portal Signing (Internal E-Sign + Verification)

export async function portalSignContract(input: {
  contractId: string;
  accessTokenId: string;
  signerType: SignerType;
  subjectId: string;
  signerName: string;
  signerEmail: string;
  signatureText: string;
  verificationCode: string;
  ipAddress: string;
  userAgent?: string;
}) {
  const contract = await db.contract.findFirst({
    where: {
      id: input.contractId,
      ...(input.signerType === SignerType.STUDENT ? { studentId: input.subjectId } : { landlordId: input.subjectId }),
      status: { in: ["SENT", "VIEWED", "PARTIALLY_SIGNED"] },
    },
    include: contractInclude,
  });
  if (!contract) throw new NotFoundError();
  if (contract.expiresAt && contract.expiresAt < new Date()) throw new ConflictError("This agreement offer has expired.");
  if (!input.signatureText.trim() || input.signatureText.trim().length < 2) {
    throw new DomainError("Type your full legal name as your electronic signature.", { signatureText: "Enter your full name." });
  }

  const verification = await verifyAndConsumePortalCode(
    input.accessTokenId,
    `SIGN_${input.contractId}`,
    input.verificationCode,
    input.signerEmail,
    input.ipAddress,
  );

  const settings = await getSettings();
  const original = contract.documents[0];
  let sourcePdf: Uint8Array;
  if (original) {
    const latestVer = await db.documentVersion.findFirst({ where: { documentId: original.id }, orderBy: { version: "desc" } });
    sourcePdf = latestVer ? await getStorage().get(latestVer.storageKey) : (await renderContractPdf(contract.id)).pdf;
  } else {
    sourcePdf = (await renderContractPdf(contract.id)).pdf;
  }

  const sourceHash = sha256(sourcePdf);
  const signedAt = new Date();
  const ref = contract.reference ?? contract.agreement?.reference ?? contract.id.slice(-8).toUpperCase();
  const signatureId = randomUUID();

  const certifiedPdf = await appendSignatureCertificate(sourcePdf, {
    organization: settings.organizationName,
    reference: ref,
    signerType: input.signerType,
    signerName: input.signerName,
    signerEmail: input.signerEmail,
    signatureText: input.signatureText.trim(),
    verificationMethod: "EMAIL_OTP",
    verifiedAt: (verification.verifiedAt ?? signedAt).toISOString(),
    signedAt: signedAt.toISOString(),
    ipAddress: input.ipAddress,
    documentSha256: sourceHash,
    signatureId,
  });

  const stored = await storeVersion({
    documentId: original?.id,
    title: `Signed ${contract.title} (${ref})`,
    category: categoryForContract(contract.type),
    contractId: contract.id,
    studentId: contract.studentId,
    landlordId: contract.landlordId,
    propertyId: contract.propertyId ?? contract.agreement?.propertyId,
    storageKey: `contracts/${contract.id}/signed-${Date.now()}.pdf`,
    fileName: `${ref}-signed.pdf`,
    pdf: certifiedPdf,
  });

  await db.$transaction(async (tx) => {
    const existingSig = await tx.signature.findFirst({
      where: { contractId: contract.id, signerType: input.signerType },
      orderBy: { createdAt: "desc" },
    });
    const certificateJson = {
      signatureId,
      verifiedAt: (verification.verifiedAt ?? signedAt).toISOString(),
      signedAt: signedAt.toISOString(),
      ipAddress: input.ipAddress,
      sourceSha256: sourceHash,
      signedSha256: stored.sha256,
    };

    if (existingSig) {
      await tx.signature.update({
        where: { id: existingSig.id },
        data: {
          documentId: stored.document.id,
          status: "SIGNED",
          signatureText: input.signatureText.trim(),
          verificationMethod: "EMAIL_OTP",
          verifiedAt: verification.verifiedAt ?? signedAt,
          signedAt,
          ipAddress: input.ipAddress,
          userAgent: input.userAgent,
          documentSha256: stored.sha256,
          certificateJson,
        },
      });
    } else {
      await tx.signature.create({
        data: {
          id: signatureId,
          contractId: contract.id,
          documentId: stored.document.id,
          signerType: input.signerType,
          studentId: contract.studentId,
          landlordId: contract.landlordId,
          signerName: input.signerName,
          signerEmail: input.signerEmail,
          status: "SIGNED",
          signatureText: input.signatureText.trim(),
          verificationMethod: "EMAIL_OTP",
          verifiedAt: verification.verifiedAt ?? signedAt,
          signedAt,
          ipAddress: input.ipAddress,
          userAgent: input.userAgent,
          documentSha256: stored.sha256,
          certificateJson,
        },
      });
    }

    await tx.contract.update({
      where: { id: contract.id },
      data: { status: "SIGNED", signedAt, viewedAt: contract.viewedAt ?? signedAt },
    });

    if (contract.agreement) {
      const ag = contract.agreement;
      await tx.rentalAgreement.update({ where: { id: ag.id }, data: { status: "ACTIVE" } });
      await tx.roomAllocation.update({ where: { id: ag.allocationId }, data: { status: "ACTIVE" } });
      await tx.student.update({ where: { id: ag.studentId }, data: { status: "ACTIVE" } });
      if (ag.allocation.applicationId) {
        await tx.studentApplication.update({ where: { id: ag.allocation.applicationId }, data: { status: "SIGNED" } });
      }
      await tx.rentSchedule.upsert({
        where: { rentalAgreementId: ag.id },
        update: {},
        create: {
          rentalAgreementId: ag.id,
          studentId: ag.studentId,
          monthlyAmount: ag.monthlyRent,
          currency: ag.currency,
          dueDay: settings.rentDueDay,
          startDate: ag.startDate,
          endDate: ag.endDate,
        },
      });
    }

    await tx.auditLog.create({
      data: {
        accessTokenId: input.accessTokenId,
        actorLabel: input.signerEmail,
        action: "contract.signed",
        entityType: "Contract",
        entityId: contract.id,
        ipAddress: input.ipAddress,
        metadata: { signerType: input.signerType, documentSha256: stored.sha256 },
      },
    });
  });

  if (contract.agreement) {
    const schedule = await db.rentSchedule.findUniqueOrThrow({ where: { rentalAgreementId: contract.agreement.id } });
    await generateInvoices(todayIn(settings.timeZone), { scheduleId: schedule.id });
  }

  await notifyManagers(contract.propertyId ?? contract.agreement?.propertyId ?? null, {
    type: "contract.signed",
    title: "Agreement signed",
    body: `${contract.title} (${ref}) was signed by ${input.signerName}.`,
    link: `/bo/contracts/${contract.id}`,
    dedupeKey: `contract-signed:${contract.id}`,
  });
  await emitEvent("contract.signed", { contractId: contract.id });
  logger.info("Contract signed internally", { contractId: contract.id });
}

export async function expireContracts(now = new Date()) {
  const { count } = await db.contract.updateMany({
    where: { status: { in: ["SENT", "VIEWED", "PARTIALLY_SIGNED"] }, expiresAt: { lt: now } },
    data: { status: "EXPIRED" },
  });
  return { expired: count };
}

export async function studentContracts(studentId: string) {
  return db.contract.findMany({
    where: { studentId },
    include: contractInclude,
    orderBy: { createdAt: "desc" },
  });
}

export async function landlordContracts(landlordId: string) {
  return db.contract.findMany({
    where: {
      OR: [
        { landlordId },
        { agreement: { property: { landlordId } } },
      ],
    },
    include: contractInclude,
    orderBy: { createdAt: "desc" },
  });
}
