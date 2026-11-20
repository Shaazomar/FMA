-- CreateEnum
CREATE TYPE "AccessSubjectType" AS ENUM ('STUDENT', 'LANDLORD');

-- CreateEnum
CREATE TYPE "RoomStatus" AS ENUM ('AVAILABLE', 'RESERVED', 'OCCUPIED', 'MAINTENANCE', 'UNAVAILABLE');

-- CreateEnum
CREATE TYPE "ContractType" AS ENUM ('STUDENT_ACCOMMODATION', 'LANDLORD_AGREEMENT', 'CHECK_IN_FORM', 'CHECK_OUT_FORM', 'OTHER');

-- CreateEnum
CREATE TYPE "SignerType" AS ENUM ('STUDENT', 'LANDLORD');

-- CreateEnum
CREATE TYPE "SignatureStatus" AS ENUM ('PENDING', 'SIGNED', 'DECLINED');

-- CreateEnum
CREATE TYPE "DepositStatus" AS ENUM ('PENDING', 'HELD', 'PARTIALLY_REFUNDED', 'REFUNDED', 'FORFEITED');

-- CreateEnum
CREATE TYPE "CleaningFrequency" AS ENUM ('ONCE', 'WEEKLY', 'BIWEEKLY', 'MONTHLY');

-- AlterEnum
BEGIN;
CREATE TYPE "ApplicationStatus_new" AS ENUM ('SUBMITTED', 'UNDER_REVIEW', 'ADDITIONAL_INFO_REQUIRED', 'APPROVED', 'REJECTED', 'ROOM_ALLOCATED', 'AGREEMENT_SENT', 'SIGNED', 'MOVE_IN_READY', 'ACTIVE', 'CANCELLED');
ALTER TABLE "public"."StudentApplication" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "StudentApplication" ALTER COLUMN "status" TYPE "ApplicationStatus_new" USING (
  CASE "status"::text
    WHEN 'DRAFT' THEN 'SUBMITTED'
    ELSE "status"::text
  END::"ApplicationStatus_new"
);
ALTER TYPE "ApplicationStatus" RENAME TO "ApplicationStatus_old";
ALTER TYPE "ApplicationStatus_new" RENAME TO "ApplicationStatus";
DROP TYPE "public"."ApplicationStatus_old";
ALTER TABLE "StudentApplication" ALTER COLUMN "status" SET DEFAULT 'SUBMITTED';
COMMIT;

-- AlterEnum
BEGIN;
CREATE TYPE "CleaningStatus_new" AS ENUM ('SCHEDULED', 'ASSIGNED', 'COMPLETED', 'VERIFIED', 'MISSED');
ALTER TABLE "public"."CleaningTask" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "CleaningTask" ALTER COLUMN "status" TYPE "CleaningStatus_new" USING (
  CASE "status"::text
    WHEN 'ACCEPTED' THEN 'ASSIGNED'
    WHEN 'IN_PROGRESS' THEN 'ASSIGNED'
    WHEN 'REJECTED' THEN 'MISSED'
    WHEN 'REQUIRES_ATTENTION' THEN 'MISSED'
    ELSE "status"::text
  END::"CleaningStatus_new"
);
ALTER TYPE "CleaningStatus" RENAME TO "CleaningStatus_old";
ALTER TYPE "CleaningStatus_new" RENAME TO "CleaningStatus";
DROP TYPE "public"."CleaningStatus_old";
ALTER TABLE "CleaningTask" ALTER COLUMN "status" SET DEFAULT 'SCHEDULED';
COMMIT;

-- AlterEnum
ALTER TYPE "DocumentCategory" ADD VALUE 'CHECK_IN_FORM';
ALTER TYPE "DocumentCategory" ADD VALUE 'CHECK_OUT_FORM';
ALTER TYPE "DocumentCategory" ADD VALUE 'OTHER';

-- AlterEnum
BEGIN;
CREATE TYPE "MaintenanceStatus_new" AS ENUM ('REPORTED', 'REVIEWED', 'IN_PROGRESS', 'RESOLVED', 'CLOSED');
ALTER TABLE "public"."MaintenanceRequest" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "MaintenanceRequest" ALTER COLUMN "status" TYPE "MaintenanceStatus_new" USING (
  CASE "status"::text
    WHEN 'SUBMITTED' THEN 'REPORTED'
    WHEN 'UNDER_REVIEW' THEN 'REVIEWED'
    WHEN 'ASSIGNED' THEN 'REVIEWED'
    WHEN 'WAITING_FOR_PARTS' THEN 'IN_PROGRESS'
    ELSE "status"::text
  END::"MaintenanceStatus_new"
);
ALTER TYPE "MaintenanceStatus" RENAME TO "MaintenanceStatus_old";
ALTER TYPE "MaintenanceStatus_new" RENAME TO "MaintenanceStatus";
DROP TYPE "public"."MaintenanceStatus_old";
ALTER TABLE "MaintenanceRequest" ALTER COLUMN "status" SET DEFAULT 'REPORTED';
COMMIT;

-- AlterEnum
ALTER TYPE "PhotoStage" ADD VALUE 'INSPECTION';

-- AlterEnum: keep only ADMIN and MANAGER (migrate STAFF -> MANAGER; remove STUDENT/LANDLORD/CLEANER user roles)
BEGIN;
DELETE FROM "UserRole" WHERE "roleId" IN (SELECT "id" FROM "Role" WHERE "name"::text IN ('LANDLORD', 'STUDENT', 'CLEANER'));
DELETE FROM "Invitation" WHERE "role"::text IN ('LANDLORD', 'STUDENT', 'CLEANER');
DELETE FROM "Role" WHERE "name"::text IN ('LANDLORD', 'STUDENT', 'CLEANER');
CREATE TYPE "RoleName_new" AS ENUM ('ADMIN', 'MANAGER');
ALTER TABLE "Role" ALTER COLUMN "name" TYPE "RoleName_new" USING (
  CASE "name"::text
    WHEN 'STAFF' THEN 'MANAGER'
    ELSE "name"::text
  END::"RoleName_new"
);
ALTER TABLE "Invitation" ALTER COLUMN "role" TYPE "RoleName_new" USING (
  CASE "role"::text
    WHEN 'STAFF' THEN 'MANAGER'
    ELSE "role"::text
  END::"RoleName_new"
);
ALTER TYPE "RoleName" RENAME TO "RoleName_old";
ALTER TYPE "RoleName_new" RENAME TO "RoleName";
DROP TYPE "public"."RoleName_old";
COMMIT;

-- AlterEnum
ALTER TYPE "StudentStatus" ADD VALUE 'MOVE_IN_READY';

-- DropForeignKey
ALTER TABLE "CleaningTask" DROP CONSTRAINT "CleaningTask_assignedToId_fkey";

-- DropForeignKey
ALTER TABLE "Landlord" DROP CONSTRAINT "Landlord_userId_fkey";

-- DropForeignKey
ALTER TABLE "Student" DROP CONSTRAINT "Student_userId_fkey";

-- DropIndex
DROP INDEX "CleaningTask_assignedToId_status_idx";

-- DropIndex
DROP INDEX "Landlord_userId_key";

-- DropIndex
DROP INDEX "Student_userId_key";

-- AlterTable
ALTER TABLE "AuditLog" ADD COLUMN     "accessTokenId" TEXT;

-- AlterTable
ALTER TABLE "CleaningTask" DROP COLUMN "acceptedAt",
DROP COLUMN "assignedToId",
DROP COLUMN "externalRef",
DROP COLUMN "startedAt",
ADD COLUMN     "missedReason" TEXT,
ADD COLUMN     "scheduleId" TEXT,
ADD COLUMN     "studentId" TEXT,
ADD COLUMN     "verificationNote" TEXT,
ADD COLUMN     "verifiedAt" TIMESTAMPTZ(3),
ADD COLUMN     "verifiedById" TEXT,
ALTER COLUMN "status" SET DEFAULT 'SCHEDULED';

-- AlterTable
ALTER TABLE "Contract" ADD COLUMN     "landlordId" TEXT,
ADD COLUMN     "propertyId" TEXT,
ADD COLUMN     "reference" TEXT,
ADD COLUMN     "templateId" TEXT,
ADD COLUMN     "terms" TEXT,
ADD COLUMN     "title" TEXT NOT NULL DEFAULT 'Rental Agreement',
ADD COLUMN     "type" "ContractType" NOT NULL DEFAULT 'STUDENT_ACCOMMODATION',
ALTER COLUMN "rentalAgreementId" DROP NOT NULL,
ALTER COLUMN "studentId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "Landlord" DROP COLUMN "userId",
ADD COLUMN     "bankAccountHolder" TEXT,
ADD COLUMN     "bankBic" TEXT,
ADD COLUMN     "bankIban" TEXT,
ADD COLUMN     "bankName" TEXT,
ADD COLUMN     "paymentNotes" TEXT;

-- AlterTable
ALTER TABLE "MaintenanceRequest" ALTER COLUMN "status" SET DEFAULT 'REPORTED';

-- AlterTable
ALTER TABLE "Notification" ADD COLUMN     "landlordId" TEXT,
ADD COLUMN     "studentId" TEXT,
ALTER COLUMN "userId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "Property" ADD COLUMN     "depositAmount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "rentDetails" TEXT;

-- AlterTable
ALTER TABLE "Room" ADD COLUMN     "status" "RoomStatus" NOT NULL DEFAULT 'AVAILABLE';

-- AlterTable: backfill Student contact fields from User before dropping userId
ALTER TABLE "Student"
ADD COLUMN     "email" TEXT,
ADD COLUMN     "name" TEXT,
ADD COLUMN     "notes" TEXT,
ADD COLUMN     "phone" TEXT,
ADD COLUMN     "whatsappOptIn" BOOLEAN NOT NULL DEFAULT false;

UPDATE "Student" s
SET "email" = u."email",
    "name" = u."name",
    "phone" = u."phone",
    "whatsappOptIn" = u."whatsappOptIn"
FROM "User" u
WHERE u."id" = s."userId";

ALTER TABLE "Student" ALTER COLUMN "email" SET NOT NULL;
ALTER TABLE "Student" ALTER COLUMN "name" SET NOT NULL;
ALTER TABLE "Student" DROP COLUMN "userId";

-- AlterTable
ALTER TABLE "StudentApplication" ADD COLUMN     "budget" INTEGER,
ADD COLUMN     "expectedDuration" TEXT,
ADD COLUMN     "formData" JSONB,
ADD COLUMN     "preferredLocation" TEXT,
ALTER COLUMN "status" SET DEFAULT 'SUBMITTED';

-- CreateTable
CREATE TABLE "ManagerPermissions" (
    "userId" TEXT NOT NULL,
    "permissionId" TEXT NOT NULL,
    "granted" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ManagerPermissions_pkey" PRIMARY KEY ("userId","permissionId")
);

-- CreateTable
CREATE TABLE "AccessToken" (
    "id" TEXT NOT NULL,
    "subjectType" "AccessSubjectType" NOT NULL,
    "studentId" TEXT,
    "landlordId" TEXT,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "revokedAt" TIMESTAMPTZ(3),
    "revokedById" TEXT,
    "lastAccessedAt" TIMESTAMPTZ(3),
    "accessCount" INTEGER NOT NULL DEFAULT 0,
    "sentAt" TIMESTAMPTZ(3),
    "createdById" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "AccessToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PortalVerification" (
    "id" TEXT NOT NULL,
    "accessTokenId" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "verifiedAt" TIMESTAMPTZ(3),
    "usedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PortalVerification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DocumentTemplate" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" "DocumentCategory" NOT NULL,
    "description" TEXT,
    "storageKey" TEXT,
    "fileName" TEXT,
    "bodyText" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "DocumentTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Signature" (
    "id" TEXT NOT NULL,
    "contractId" TEXT NOT NULL,
    "documentId" TEXT,
    "signerType" "SignerType" NOT NULL,
    "studentId" TEXT,
    "landlordId" TEXT,
    "signerName" TEXT NOT NULL,
    "signerEmail" TEXT NOT NULL,
    "status" "SignatureStatus" NOT NULL DEFAULT 'PENDING',
    "signatureText" TEXT,
    "signatureImageKey" TEXT,
    "verificationMethod" TEXT NOT NULL DEFAULT 'EMAIL_OTP',
    "verifiedAt" TIMESTAMPTZ(3),
    "signedAt" TIMESTAMPTZ(3),
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "documentSha256" TEXT,
    "certificateJson" JSONB,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Signature_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Deposit" (
    "id" TEXT NOT NULL,
    "rentalAgreementId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "amountPaid" INTEGER NOT NULL DEFAULT 0,
    "deductions" INTEGER NOT NULL DEFAULT 0,
    "refundedAmount" INTEGER NOT NULL DEFAULT 0,
    "currency" TEXT NOT NULL DEFAULT 'EUR',
    "status" "DepositStatus" NOT NULL DEFAULT 'PENDING',
    "paidAt" TIMESTAMPTZ(3),
    "settledAt" TIMESTAMPTZ(3),
    "deductionNotes" TEXT,
    "refundReference" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Deposit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CleaningSchedule" (
    "id" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "roomId" TEXT,
    "studentId" TEXT,
    "title" TEXT NOT NULL,
    "instructions" TEXT,
    "frequency" "CleaningFrequency" NOT NULL DEFAULT 'WEEKLY',
    "nextDueAt" TIMESTAMPTZ(3) NOT NULL,
    "checklist" TEXT[],
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "CleaningSchedule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CheckIn" (
    "id" TEXT NOT NULL,
    "allocationId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "roomId" TEXT NOT NULL,
    "bedId" TEXT NOT NULL,
    "checkInDate" DATE NOT NULL,
    "inventory" JSONB NOT NULL DEFAULT '[]',
    "roomCondition" TEXT NOT NULL,
    "depositConfirmed" BOOLEAN NOT NULL DEFAULT false,
    "signedDocsVerified" BOOLEAN NOT NULL DEFAULT false,
    "acknowledgedByStudent" BOOLEAN NOT NULL DEFAULT false,
    "acknowledgedAt" TIMESTAMPTZ(3),
    "acknowledgementNote" TEXT,
    "notes" TEXT,
    "conductedById" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "CheckIn_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CheckOut" (
    "id" TEXT NOT NULL,
    "allocationId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "roomId" TEXT NOT NULL,
    "bedId" TEXT NOT NULL,
    "checkOutDate" DATE NOT NULL,
    "roomInspection" TEXT NOT NULL,
    "inventoryVerification" JSONB NOT NULL DEFAULT '[]',
    "damages" TEXT,
    "damageCost" INTEGER NOT NULL DEFAULT 0,
    "cleaningVerified" BOOLEAN NOT NULL DEFAULT false,
    "cleaningNotes" TEXT,
    "depositDeductions" INTEGER NOT NULL DEFAULT 0,
    "refundAmount" INTEGER NOT NULL DEFAULT 0,
    "settlementNotes" TEXT,
    "roomStatusAfter" "RoomStatus" NOT NULL DEFAULT 'AVAILABLE',
    "completedAt" TIMESTAMPTZ(3),
    "conductedById" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "CheckOut_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InspectionPhoto" (
    "id" TEXT NOT NULL,
    "checkInId" TEXT,
    "checkOutId" TEXT,
    "storageKey" TEXT NOT NULL,
    "caption" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InspectionPhoto_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ManagerPermissions_permissionId_idx" ON "ManagerPermissions"("permissionId");

-- CreateIndex
CREATE UNIQUE INDEX "AccessToken_tokenHash_key" ON "AccessToken"("tokenHash");

-- CreateIndex
CREATE INDEX "AccessToken_studentId_revokedAt_idx" ON "AccessToken"("studentId", "revokedAt");

-- CreateIndex
CREATE INDEX "AccessToken_landlordId_revokedAt_idx" ON "AccessToken"("landlordId", "revokedAt");

-- CreateIndex
CREATE INDEX "AccessToken_expiresAt_idx" ON "AccessToken"("expiresAt");

-- CreateIndex
CREATE INDEX "PortalVerification_accessTokenId_purpose_idx" ON "PortalVerification"("accessTokenId", "purpose");

-- CreateIndex
CREATE INDEX "DocumentTemplate_category_isActive_idx" ON "DocumentTemplate"("category", "isActive");

-- CreateIndex
CREATE INDEX "Signature_contractId_status_idx" ON "Signature"("contractId", "status");

-- CreateIndex
CREATE INDEX "Signature_studentId_idx" ON "Signature"("studentId");

-- CreateIndex
CREATE INDEX "Signature_landlordId_idx" ON "Signature"("landlordId");

-- CreateIndex
CREATE UNIQUE INDEX "Deposit_rentalAgreementId_key" ON "Deposit"("rentalAgreementId");

-- CreateIndex
CREATE INDEX "Deposit_studentId_status_idx" ON "Deposit"("studentId", "status");

-- CreateIndex
CREATE INDEX "Deposit_propertyId_status_idx" ON "Deposit"("propertyId", "status");

-- CreateIndex
CREATE INDEX "CleaningSchedule_propertyId_isActive_idx" ON "CleaningSchedule"("propertyId", "isActive");

-- CreateIndex
CREATE INDEX "CleaningSchedule_studentId_idx" ON "CleaningSchedule"("studentId");

-- CreateIndex
CREATE INDEX "CleaningSchedule_nextDueAt_idx" ON "CleaningSchedule"("nextDueAt");

-- CreateIndex
CREATE UNIQUE INDEX "CheckIn_allocationId_key" ON "CheckIn"("allocationId");

-- CreateIndex
CREATE INDEX "CheckIn_studentId_idx" ON "CheckIn"("studentId");

-- CreateIndex
CREATE INDEX "CheckIn_propertyId_checkInDate_idx" ON "CheckIn"("propertyId", "checkInDate");

-- CreateIndex
CREATE UNIQUE INDEX "CheckOut_allocationId_key" ON "CheckOut"("allocationId");

-- CreateIndex
CREATE INDEX "CheckOut_studentId_idx" ON "CheckOut"("studentId");

-- CreateIndex
CREATE INDEX "CheckOut_propertyId_checkOutDate_idx" ON "CheckOut"("propertyId", "checkOutDate");

-- CreateIndex
CREATE INDEX "InspectionPhoto_checkInId_idx" ON "InspectionPhoto"("checkInId");

-- CreateIndex
CREATE INDEX "InspectionPhoto_checkOutId_idx" ON "InspectionPhoto"("checkOutId");

-- CreateIndex
CREATE INDEX "AuditLog_accessTokenId_idx" ON "AuditLog"("accessTokenId");

-- CreateIndex
CREATE INDEX "CleaningTask_studentId_status_idx" ON "CleaningTask"("studentId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Contract_reference_key" ON "Contract"("reference");

-- CreateIndex
CREATE INDEX "Contract_landlordId_status_idx" ON "Contract"("landlordId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Landlord_email_key" ON "Landlord"("email");

-- CreateIndex
CREATE INDEX "Notification_studentId_channel_readAt_idx" ON "Notification"("studentId", "channel", "readAt");

-- CreateIndex
CREATE INDEX "Notification_landlordId_channel_readAt_idx" ON "Notification"("landlordId", "channel", "readAt");

-- CreateIndex
CREATE UNIQUE INDEX "Notification_studentId_channel_dedupeKey_key" ON "Notification"("studentId", "channel", "dedupeKey");

-- CreateIndex
CREATE UNIQUE INDEX "Notification_landlordId_channel_dedupeKey_key" ON "Notification"("landlordId", "channel", "dedupeKey");

-- CreateIndex
CREATE INDEX "Room_status_idx" ON "Room"("status");

-- CreateIndex
CREATE UNIQUE INDEX "Student_email_key" ON "Student"("email");

-- CreateIndex
CREATE INDEX "Student_name_idx" ON "Student"("name");

-- AddForeignKey
ALTER TABLE "ManagerPermissions" ADD CONSTRAINT "ManagerPermissions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ManagerPermissions" ADD CONSTRAINT "ManagerPermissions_permissionId_fkey" FOREIGN KEY ("permissionId") REFERENCES "Permission"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccessToken" ADD CONSTRAINT "AccessToken_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccessToken" ADD CONSTRAINT "AccessToken_landlordId_fkey" FOREIGN KEY ("landlordId") REFERENCES "Landlord"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccessToken" ADD CONSTRAINT "AccessToken_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccessToken" ADD CONSTRAINT "AccessToken_revokedById_fkey" FOREIGN KEY ("revokedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PortalVerification" ADD CONSTRAINT "PortalVerification_accessTokenId_fkey" FOREIGN KEY ("accessTokenId") REFERENCES "AccessToken"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentTemplate" ADD CONSTRAINT "DocumentTemplate_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contract" ADD CONSTRAINT "Contract_landlordId_fkey" FOREIGN KEY ("landlordId") REFERENCES "Landlord"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contract" ADD CONSTRAINT "Contract_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contract" ADD CONSTRAINT "Contract_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "DocumentTemplate"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Signature" ADD CONSTRAINT "Signature_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "Contract"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Signature" ADD CONSTRAINT "Signature_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "Document"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Signature" ADD CONSTRAINT "Signature_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Signature" ADD CONSTRAINT "Signature_landlordId_fkey" FOREIGN KEY ("landlordId") REFERENCES "Landlord"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Deposit" ADD CONSTRAINT "Deposit_rentalAgreementId_fkey" FOREIGN KEY ("rentalAgreementId") REFERENCES "RentalAgreement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Deposit" ADD CONSTRAINT "Deposit_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Deposit" ADD CONSTRAINT "Deposit_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CleaningSchedule" ADD CONSTRAINT "CleaningSchedule_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CleaningSchedule" ADD CONSTRAINT "CleaningSchedule_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "Room"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CleaningSchedule" ADD CONSTRAINT "CleaningSchedule_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CleaningSchedule" ADD CONSTRAINT "CleaningSchedule_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CleaningTask" ADD CONSTRAINT "CleaningTask_scheduleId_fkey" FOREIGN KEY ("scheduleId") REFERENCES "CleaningSchedule"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CleaningTask" ADD CONSTRAINT "CleaningTask_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CleaningTask" ADD CONSTRAINT "CleaningTask_verifiedById_fkey" FOREIGN KEY ("verifiedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CheckIn" ADD CONSTRAINT "CheckIn_allocationId_fkey" FOREIGN KEY ("allocationId") REFERENCES "RoomAllocation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CheckIn" ADD CONSTRAINT "CheckIn_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CheckIn" ADD CONSTRAINT "CheckIn_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CheckIn" ADD CONSTRAINT "CheckIn_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "Room"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CheckIn" ADD CONSTRAINT "CheckIn_bedId_fkey" FOREIGN KEY ("bedId") REFERENCES "Bed"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CheckIn" ADD CONSTRAINT "CheckIn_conductedById_fkey" FOREIGN KEY ("conductedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CheckOut" ADD CONSTRAINT "CheckOut_allocationId_fkey" FOREIGN KEY ("allocationId") REFERENCES "RoomAllocation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CheckOut" ADD CONSTRAINT "CheckOut_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CheckOut" ADD CONSTRAINT "CheckOut_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CheckOut" ADD CONSTRAINT "CheckOut_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "Room"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CheckOut" ADD CONSTRAINT "CheckOut_bedId_fkey" FOREIGN KEY ("bedId") REFERENCES "Bed"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CheckOut" ADD CONSTRAINT "CheckOut_conductedById_fkey" FOREIGN KEY ("conductedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InspectionPhoto" ADD CONSTRAINT "InspectionPhoto_checkInId_fkey" FOREIGN KEY ("checkInId") REFERENCES "CheckIn"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InspectionPhoto" ADD CONSTRAINT "InspectionPhoto_checkOutId_fkey" FOREIGN KEY ("checkOutId") REFERENCES "CheckOut"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_landlordId_fkey" FOREIGN KEY ("landlordId") REFERENCES "Landlord"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_accessTokenId_fkey" FOREIGN KEY ("accessTokenId") REFERENCES "AccessToken"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Hand-written CHECK constraints & sequences
ALTER TABLE "Deposit" ADD CONSTRAINT "deposit_amounts" CHECK ("amount" >= 0 AND "amountPaid" >= 0 AND "deductions" >= 0 AND "refundedAmount" >= 0);
ALTER TABLE "CheckOut" ADD CONSTRAINT "checkout_amounts" CHECK ("damageCost" >= 0 AND "depositDeductions" >= 0 AND "refundAmount" >= 0);
ALTER TABLE "Property" ADD CONSTRAINT "property_deposit" CHECK ("depositAmount" >= 0);
CREATE SEQUENCE IF NOT EXISTS "contract_number_seq";

