/*
  Warnings:

  - You are about to drop the column `notifyOn25Percent` on the `CommunicationSettings` table. All the data in the column will be lost.
  - You are about to drop the column `notifyOn50Percent` on the `CommunicationSettings` table. All the data in the column will be lost.
  - You are about to drop the column `notifyOn70Percent` on the `CommunicationSettings` table. All the data in the column will be lost.
  - You are about to drop the column `notifyViaEmail` on the `CommunicationSettings` table. All the data in the column will be lost.
  - You are about to drop the column `notifyViaSms` on the `CommunicationSettings` table. All the data in the column will be lost.
  - Added the required column `updatedAt` to the `CommunicationSettings` table without a default value. This is not possible if the table is not empty.

*/
-- CreateEnum
CREATE TYPE "UserStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'SUSPENDED', 'PENDING_VERIFICATION');

-- DropForeignKey
ALTER TABLE "CommunicationSettings" DROP CONSTRAINT "CommunicationSettings_userId_fkey";

-- DropIndex
DROP INDEX "CommunicationSettings_userId_idx";

-- AlterTable
ALTER TABLE "CommunicationSettings" DROP COLUMN "notifyOn25Percent",
DROP COLUMN "notifyOn50Percent",
DROP COLUMN "notifyOn70Percent",
DROP COLUMN "notifyViaEmail",
DROP COLUMN "notifyViaSms",
ADD COLUMN     "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "dataUsageAlerts" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "dataUsageThreshold" INTEGER NOT NULL DEFAULT 80,
ADD COLUMN     "emailNotifications" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "marketingEmails" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "planExpiryAlert" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "planExpiryDaysAhead" INTEGER NOT NULL DEFAULT 3,
ADD COLUMN     "smsNotifications" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "lastLoginAt" TIMESTAMP(3),
ADD COLUMN     "lastLoginIp" TEXT,
ADD COLUMN     "status" "UserStatus" NOT NULL DEFAULT 'ACTIVE';

-- CreateTable
CREATE TABLE "UserActivity" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "action" TEXT NOT NULL,
    "details" JSONB,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserActivity_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "UserActivity_userId_idx" ON "UserActivity"("userId");

-- CreateIndex
CREATE INDEX "UserActivity_action_idx" ON "UserActivity"("action");

-- CreateIndex
CREATE INDEX "UserActivity_createdAt_idx" ON "UserActivity"("createdAt");

-- AddForeignKey
ALTER TABLE "UserActivity" ADD CONSTRAINT "UserActivity_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunicationSettings" ADD CONSTRAINT "CommunicationSettings_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
