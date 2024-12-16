import { OrderResult } from 'src/order/types/order.types';

// src/checkout/interfaces/checkout-response.interface.ts
import { OrderStatus } from '@prisma/client';

export interface CheckoutResponse {
  success: boolean;
  sessionId?: string; // Optional çünkü orijinal response'da yok
  orders: Array<{
    order: {
      id: number;
      userId: number;
      productId: number;
      amount: number;
      currency: string;
      status: OrderStatus;
      createdAt: Date;
      updatedAt: Date;
    };
    plan: {
      id: string;
      userId: number;
      mayaId: string;
      customerId: number;
      esimId: number;
      planTypeId: string;
      status: string;
      autoRecharge: boolean;
      startTime: Date;
      endTime: Date | null;
      dateActivated: Date | null;
      networkStatus: string;
      dataQuotaBytes: string;
      dataBytesRemaining: string;
      dataBytesUsedPercent: number | null;
      countriesEnabled: string[];
      price: number;
      createdAt: Date;
      updatedAt: Date;
    };
    user?: {
      balance: {
        id: number;
        userId: number;
        balance: number;
        createdAt: Date;
        updatedAt: Date;
      };
      name: string;
    };
    message?: string;
  }>;
  totalAmount: number;
  processedItems: number;
  successToken?: string;
}
