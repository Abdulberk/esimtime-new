/*
  Warnings:

  - You are about to drop the column `blockHeight` on the `CryptoTransaction` table. All the data in the column will be lost.
  - Added the required column `expiresAt` to the `CryptoTransaction` table without a default value. This is not possible if the table is not empty.

*/
-- DropIndex
DROP INDEX "CryptoTransaction_status_idx";

-- DropIndex
DROP INDEX "CryptoTransaction_txHash_idx";

-- DropIndex
DROP INDEX "CryptoTransaction_txHash_key";

-- DropIndex
DROP INDEX "CryptoTransaction_walletId_idx";

-- AlterTable
ALTER TABLE "CryptoTransaction" DROP COLUMN "blockHeight",
ADD COLUMN     "description" TEXT,
ADD COLUMN     "expiresAt" TIMESTAMP(3) NOT NULL,
ADD COLUMN     "metadata" JSONB,
ALTER COLUMN "txHash" DROP NOT NULL;
