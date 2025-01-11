import { CryptoPaymentStatus } from '@prisma/client';

// src/payment/crypto/interfaces/payment.interface.ts
export interface IPaymentResponse {
  success: boolean;
  paymentId: number;
  walletAddress: string;
  amount: number;
  currency: string;
  status: CryptoPaymentStatus;
  expiresAt: Date;
}

export interface IPaymentVerification {
  success: boolean;
  paymentId: number;
  status: CryptoPaymentStatus;
  transactionHash?: string;
  confirmations: number;
  fee?: number;
  timestamp?: number;
}

export interface IPaymentDetails {
  id: number;
  amount: number;
  currency: string;
  status: CryptoPaymentStatus;
  walletAddress: string;
  txHash?: string;
  confirmations: number;
  description?: string;
  createdAt: Date;
  updatedAt: Date;
  completedAt?: Date;
  expiresAt: Date;
  metadata?: any;
}
