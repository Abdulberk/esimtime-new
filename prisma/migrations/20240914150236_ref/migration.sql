-- DropForeignKey
ALTER TABLE "ProductTemplate" DROP CONSTRAINT "ProductTemplate_planTypeId_fkey";

-- AlterTable
ALTER TABLE "ProductTemplate" ALTER COLUMN "planTypeId" DROP NOT NULL;

-- AddForeignKey
ALTER TABLE "ProductTemplate" ADD CONSTRAINT "ProductTemplate_planTypeId_fkey" FOREIGN KEY ("planTypeId") REFERENCES "PlanType"("id") ON DELETE SET NULL ON UPDATE CASCADE;
