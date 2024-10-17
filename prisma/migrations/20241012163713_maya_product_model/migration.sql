/*
  Warnings:

  - A unique constraint covering the columns `[planTypeId]` on the table `ProductTemplate` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "PlanType" ADD COLUMN     "policyName" TEXT,
ADD COLUMN     "uid" TEXT;

-- CreateTable
CREATE TABLE "MayaProduct" (
    "id" TEXT NOT NULL,
    "region" TEXT,
    "country_iso2" TEXT,
    "country_iso3" TEXT,
    "country_name" TEXT,
    "data_gb" INTEGER NOT NULL,
    "unlimited_data" BOOLEAN NOT NULL,
    "duration_days" INTEGER NOT NULL,
    "price" TEXT NOT NULL,
    "plan_type" TEXT NOT NULL,
    "countries_enabled" TEXT[],

    CONSTRAINT "MayaProduct_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ProductTemplate_planTypeId_key" ON "ProductTemplate"("planTypeId");
