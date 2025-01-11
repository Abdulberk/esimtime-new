// src/payment/crypto/types/metadata.types.ts
export interface TransactionMetadata {
  createdAt: Date;
  expectedAmount: number;
  userRequested: boolean;
  amountInSmallestUnit: number;
  completedAt?: Date;
  transactionHash?: string;
  statusReason?: string;
  confirmations?: number;
  updatedAt?: Date;
  privateKey?: string;
}
