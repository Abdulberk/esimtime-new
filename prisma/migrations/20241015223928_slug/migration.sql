/*
  Warnings:

  - A unique constraint covering the columns `[slug]` on the table `ProductTemplate` will be added. If there are existing duplicate values, this will fail.
  - Made the column `slug` on table `ProductTemplate` required. This step will fail if there are existing NULL values in that column.

*/
-- AlterTable
ALTER TABLE "ProductTemplate" ALTER COLUMN "slug" SET NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "ProductTemplate_slug_key" ON "ProductTemplate"("slug");
