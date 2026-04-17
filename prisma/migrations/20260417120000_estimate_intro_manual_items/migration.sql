-- AlterTable
ALTER TABLE "Estimate" ADD COLUMN "intro" TEXT NOT NULL DEFAULT '';

-- AlterTable: manual rows without catalog service
ALTER TABLE "EstimateItem" ALTER COLUMN "serviceId" DROP NOT NULL;
