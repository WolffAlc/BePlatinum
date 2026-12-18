-- CreateTable
CREATE TABLE "ProfileSnapshot" (
    "psnId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProfileSnapshot_pkey" PRIMARY KEY ("psnId")
);

-- CreateTable
CREATE TABLE "TitlesSnapshot" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "offset" INTEGER NOT NULL,
    "limit" INTEGER NOT NULL,
    "totalItemCount" INTEGER NOT NULL,
    "payload" JSONB NOT NULL,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TitlesSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TitleTrophiesSnapshot" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "communicationId" TEXT NOT NULL,
    "serviceName" TEXT NOT NULL,
    "trophyGroupId" TEXT NOT NULL,
    "offset" INTEGER NOT NULL,
    "limit" INTEGER NOT NULL,
    "payload" JSONB NOT NULL,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TitleTrophiesSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FeatureFlag" (
    "key" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "description" TEXT NOT NULL DEFAULT '',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FeatureFlag_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE UNIQUE INDEX "ProfileSnapshot_accountId_key" ON "ProfileSnapshot"("accountId");
CREATE INDEX "ProfileSnapshot_accountId_idx" ON "ProfileSnapshot"("accountId");
CREATE INDEX "ProfileSnapshot_expiresAt_idx" ON "ProfileSnapshot"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "TitlesSnapshot_accountId_offset_limit_key" ON "TitlesSnapshot"("accountId", "offset", "limit");
CREATE INDEX "TitlesSnapshot_accountId_idx" ON "TitlesSnapshot"("accountId");
CREATE INDEX "TitlesSnapshot_expiresAt_idx" ON "TitlesSnapshot"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "TitleTrophiesSnapshot_accountId_communicationId_serviceName_t_key" ON "TitleTrophiesSnapshot"("accountId", "communicationId", "serviceName", "trophyGroupId", "offset", "limit");
CREATE INDEX "TitleTrophiesSnapshot_accountId_communicationId_idx" ON "TitleTrophiesSnapshot"("accountId", "communicationId");
CREATE INDEX "TitleTrophiesSnapshot_expiresAt_idx" ON "TitleTrophiesSnapshot"("expiresAt");
