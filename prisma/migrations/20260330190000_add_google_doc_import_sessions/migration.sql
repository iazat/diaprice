-- CreateTable
CREATE TABLE "ImportSession" (
    "id" TEXT NOT NULL,
    "sourceType" TEXT NOT NULL DEFAULT 'google_doc',
    "sourceUrl" TEXT NOT NULL,
    "sourceTitle" TEXT,
    "rawText" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "parserVersion" TEXT NOT NULL DEFAULT 'google-doc-v1',
    "summaryJson" JSONB NOT NULL,
    "finalizedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdByUserId" TEXT NOT NULL,

    CONSTRAINT "ImportSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ImportSessionItem" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "orderIndex" INTEGER NOT NULL,
    "sourceText" TEXT NOT NULL,
    "parsedJson" JSONB NOT NULL,
    "categoryName" TEXT NOT NULL,
    "serviceName" TEXT NOT NULL,
    "description" TEXT,
    "unit" TEXT NOT NULL,
    "price" DOUBLE PRECISION,
    "serviceType" TEXT NOT NULL DEFAULT 'fixed',
    "status" TEXT NOT NULL DEFAULT 'draft',
    "comment" TEXT,
    "confidence" DOUBLE PRECISION NOT NULL DEFAULT 0.5,
    "needsReview" BOOLEAN NOT NULL DEFAULT true,
    "reviewReason" TEXT,
    "duplicateServiceId" INTEGER,
    "duplicateServiceName" TEXT,
    "chosenAction" TEXT NOT NULL DEFAULT 'import_new',
    "chosenExistingServiceId" INTEGER,
    "approved" BOOLEAN NOT NULL DEFAULT false,
    "skipped" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ImportSessionItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ImportSession_createdByUserId_idx" ON "ImportSession"("createdByUserId");

-- CreateIndex
CREATE INDEX "ImportSession_status_idx" ON "ImportSession"("status");

-- CreateIndex
CREATE INDEX "ImportSessionItem_sessionId_orderIndex_idx" ON "ImportSessionItem"("sessionId", "orderIndex");

-- AddForeignKey
ALTER TABLE "ImportSession" ADD CONSTRAINT "ImportSession_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImportSessionItem" ADD CONSTRAINT "ImportSessionItem_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "ImportSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;
