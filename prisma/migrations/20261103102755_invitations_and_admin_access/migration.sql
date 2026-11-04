-- CreateEnum
CREATE TYPE "InvitationStatus" AS ENUM ('PENDING', 'ACCEPTED', 'EXPIRED', 'REVOKED', 'FAILED');

-- AlterTable
ALTER TABLE "Session" ADD COLUMN     "accessCodeKey" TEXT,
ADD COLUMN     "accessVerifiedAt" TIMESTAMPTZ(3);

-- CreateTable
CREATE TABLE "Invitation" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "role" "RoleName" NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "status" "InvitationStatus" NOT NULL DEFAULT 'PENDING',
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "invitedById" TEXT,
    "sentAt" TIMESTAMPTZ(3),
    "sendCount" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "acceptedAt" TIMESTAMPTZ(3),
    "revokedAt" TIMESTAMPTZ(3),
    "revokedById" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Invitation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Invitation_userId_key" ON "Invitation"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Invitation_tokenHash_key" ON "Invitation"("tokenHash");

-- CreateIndex
CREATE INDEX "Invitation_status_expiresAt_idx" ON "Invitation"("status", "expiresAt");

-- AddForeignKey
ALTER TABLE "Invitation" ADD CONSTRAINT "Invitation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invitation" ADD CONSTRAINT "Invitation_invitedById_fkey" FOREIGN KEY ("invitedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invitation" ADD CONSTRAINT "Invitation_revokedById_fkey" FOREIGN KEY ("revokedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Data: carry over invitations sent before this table existed. The token hash
-- uses the same SHA-256 scheme, so links already emailed keep working until
-- they expire. Accounts that already set a password are left alone.
-- ---------------------------------------------------------------------------
INSERT INTO "Invitation" ("id", "userId", "email", "role", "tokenHash", "status", "expiresAt", "sentAt", "sendCount", "createdAt", "updatedAt")
SELECT DISTINCT ON (u."id")
       gen_random_uuid()::text, u."id", u."email", r."name", t."tokenHash",
       CASE WHEN t."expiresAt" > now() THEN 'PENDING'::"InvitationStatus" ELSE 'EXPIRED'::"InvitationStatus" END,
       t."expiresAt", t."createdAt", 1, t."createdAt", now()
FROM "AuthToken" t
JOIN "User" u ON u."id" = t."userId"
JOIN "UserRole" ur ON ur."userId" = u."id"
JOIN "Role" r ON r."id" = ur."roleId"
WHERE t."type" = 'INVITE' AND t."usedAt" IS NULL AND u."passwordHash" IS NULL
ORDER BY u."id", t."createdAt" DESC
ON CONFLICT DO NOTHING;
