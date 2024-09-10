-- AlterTable
ALTER TABLE "Plan" ADD COLUMN     "dataBytesUsedPercent" DOUBLE PRECISION;

-- CreateIndex
CREATE INDEX "Plan_mayaId_idx" ON "Plan"("mayaId");

-- CreateIndex
CREATE INDEX "Plan_userId_idx" ON "Plan"("userId");

-- CreateIndex
CREATE INDEX "Plan_customerId_idx" ON "Plan"("customerId");
