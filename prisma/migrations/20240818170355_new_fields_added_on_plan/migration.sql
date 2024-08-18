-- AlterTable
ALTER TABLE "Plan" ADD COLUMN     "countriesEnabled" TEXT[],
ADD COLUMN     "dataBytesRemaining" INTEGER,
ADD COLUMN     "dataQuotaBytes" INTEGER,
ADD COLUMN     "dateActivated" TIMESTAMP(3),
ADD COLUMN     "endTime" TIMESTAMP(3),
ADD COLUMN     "networkStatus" TEXT,
ADD COLUMN     "startTime" TIMESTAMP(3);
