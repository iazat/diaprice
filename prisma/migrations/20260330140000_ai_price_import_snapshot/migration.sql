-- CreateTable
CREATE TABLE "AiPriceImportSnapshot" (
    "id" TEXT NOT NULL,
    "sourceName" TEXT NOT NULL DEFAULT '',
    "requestedAdapter" TEXT NOT NULL,
    "effectiveAdapter" TEXT NOT NULL,
    "usedFallbackToMock" BOOLEAN NOT NULL DEFAULT false,
    "fallbackReason" TEXT,
    "mappingPolicy" TEXT NOT NULL,
    "allowLowConfidence" BOOLEAN NOT NULL DEFAULT false,
    "rowsJson" JSONB NOT NULL,
    "globalWarningsJson" JSONB NOT NULL,
    "importedCount" INTEGER NOT NULL DEFAULT 0,
    "skippedCount" INTEGER NOT NULL DEFAULT 0,
    "skipReasonsJson" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdByUserId" TEXT NOT NULL,

    CONSTRAINT "AiPriceImportSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AiPriceImportSnapshot_createdByUserId_idx" ON "AiPriceImportSnapshot"("createdByUserId");

-- AddForeignKey
ALTER TABLE "AiPriceImportSnapshot" ADD CONSTRAINT "AiPriceImportSnapshot_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
