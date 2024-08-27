/*
  Warnings:

  - You are about to drop the column `assignedTo` on the `Ticket` table. All the data in the column will be lost.

*/
-- DropForeignKey
ALTER TABLE "Ticket" DROP CONSTRAINT "Ticket_assignedTo_fkey";

-- DropIndex
DROP INDEX "Ticket_assignedTo_idx";

-- AlterTable
ALTER TABLE "Ticket" DROP COLUMN "assignedTo";
