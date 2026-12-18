-- CreateTable
CREATE TABLE "PrivacyOptOut" (
    "psnId" TEXT NOT NULL,
    "reason" TEXT NOT NULL DEFAULT 'user_request',
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PrivacyOptOut_pkey" PRIMARY KEY ("psnId")
);
