/*
  Warnings:

  - A unique constraint covering the columns `[uid]` on the table `PlanType` will be added. If there are existing duplicate values, this will fail.

*/
-- CreateIndex
CREATE UNIQUE INDEX "PlanType_uid_key" ON "PlanType"("uid");
