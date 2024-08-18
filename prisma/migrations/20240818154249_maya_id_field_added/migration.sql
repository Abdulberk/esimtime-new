/*
  Warnings:

  - A unique constraint covering the columns `[mayaId]` on the table `Plan` will be added. If there are existing duplicate values, this will fail.
  - Added the required column `mayaId` to the `Plan` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "Plan" ADD COLUMN     "mayaId" TEXT NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "Plan_mayaId_key" ON "Plan"("mayaId");
