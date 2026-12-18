-- DropIndex
DROP INDEX "ProfileSnapshot_accountId_key";

-- AlterTable
ALTER TABLE "PrivacyOptOut" ADD COLUMN "accountId" TEXT;

-- CreateIndex
CREATE INDEX "PrivacyOptOut_accountId_idx" ON "PrivacyOptOut"("accountId");
