-- AlterTable
ALTER TABLE "ProductTemplate" ADD COLUMN     "mayaProductId" TEXT;

-- CreateIndex
CREATE INDEX "ProductTemplate_inShowCase_idx" ON "ProductTemplate"("inShowCase");
