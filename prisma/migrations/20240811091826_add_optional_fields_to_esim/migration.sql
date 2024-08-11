/*
  Warnings:

  - The `status` column on the `Esim` table would be dropped and recreated. This will lead to data loss if there is data in the column.

*/
-- CreateEnum
CREATE TYPE "EsimNetworkStatus" AS ENUM ('ENABLED', 'DISABLED');

-- CreateEnum
CREATE TYPE "EsimState" AS ENUM ('RELEASED', 'ACTIVE', 'DISABLED', 'ENABLED', 'DOWNLOADED', 'INSTALLED', 'ERROR');

-- AlterEnum
ALTER TYPE "PlanStatus" ADD VALUE 'SCHEDULED';

-- AlterTable
ALTER TABLE "Esim" ADD COLUMN     "activationCode" TEXT,
ADD COLUMN     "apn" TEXT,
ADD COLUMN     "autoApn" INTEGER,
ADD COLUMN     "customerId" TEXT,
ADD COLUMN     "manualCode" TEXT,
ADD COLUMN     "networkStatus" "EsimNetworkStatus" NOT NULL DEFAULT 'ENABLED',
ADD COLUMN     "region" TEXT,
ADD COLUMN     "serviceStatus" TEXT,
ADD COLUMN     "smdpAddress" TEXT,
ADD COLUMN     "tag" TEXT,
DROP COLUMN "status",
ADD COLUMN     "status" "EsimState";

-- DropEnum
DROP TYPE "EsimStatus";

-- CreateIndex
CREATE INDEX "AccountBalance_userId_idx" ON "AccountBalance"("userId");

-- CreateIndex
CREATE INDEX "Esim_uid_idx" ON "Esim"("uid");

-- CreateIndex
CREATE INDEX "Esim_tag_idx" ON "Esim"("tag");

-- CreateIndex
CREATE INDEX "Esim_status_idx" ON "Esim"("status");

-- CreateIndex
CREATE INDEX "Esim_serviceStatus_idx" ON "Esim"("serviceStatus");

-- CreateIndex
CREATE INDEX "Esim_networkStatus_idx" ON "Esim"("networkStatus");

-- CreateIndex
CREATE INDEX "Esim_activationCode_idx" ON "Esim"("activationCode");

-- CreateIndex
CREATE INDEX "Esim_manualCode_idx" ON "Esim"("manualCode");

-- CreateIndex
CREATE INDEX "Esim_userId_idx" ON "Esim"("userId");

-- CreateIndex
CREATE INDEX "Plan_esimId_idx" ON "Plan"("esimId");

-- CreateIndex
CREATE INDEX "Plan_planTypeId_idx" ON "Plan"("planTypeId");

-- CreateIndex
CREATE INDEX "Plan_status_idx" ON "Plan"("status");

-- CreateIndex
CREATE INDEX "PlanType_name_idx" ON "PlanType"("name");

-- CreateIndex
CREATE INDEX "PlanType_dataQuotaMb_idx" ON "PlanType"("dataQuotaMb");

-- CreateIndex
CREATE INDEX "PlanType_validityDays_idx" ON "PlanType"("validityDays");

-- CreateIndex
CREATE INDEX "PlanType_countries_idx" ON "PlanType"("countries");

-- CreateIndex
CREATE INDEX "PlanType_policyId_idx" ON "PlanType"("policyId");

-- CreateIndex
CREATE INDEX "ProductTemplate_templateName_idx" ON "ProductTemplate"("templateName");

-- CreateIndex
CREATE INDEX "ProductTemplate_templateGroup_idx" ON "ProductTemplate"("templateGroup");

-- CreateIndex
CREATE INDEX "ProductTemplate_region_idx" ON "ProductTemplate"("region");

-- CreateIndex
CREATE INDEX "ProductTemplate_validCountry_idx" ON "ProductTemplate"("validCountry");

-- CreateIndex
CREATE INDEX "ProductTemplate_trafficPolicyId_idx" ON "ProductTemplate"("trafficPolicyId");

-- CreateIndex
CREATE INDEX "ProductTemplate_trafficPolicyName_idx" ON "ProductTemplate"("trafficPolicyName");

-- CreateIndex
CREATE INDEX "ProductTemplate_maxDataAllowance_idx" ON "ProductTemplate"("maxDataAllowance");

-- CreateIndex
CREATE INDEX "ProductTemplate_validityDays_idx" ON "ProductTemplate"("validityDays");

-- CreateIndex
CREATE INDEX "ProductTemplate_price_idx" ON "ProductTemplate"("price");

-- CreateIndex
CREATE INDEX "ProductTemplate_planTypeId_idx" ON "ProductTemplate"("planTypeId");

-- CreateIndex
CREATE INDEX "User_name_idx" ON "User"("name");

-- CreateIndex
CREATE INDEX "User_phone_idx" ON "User"("phone");
