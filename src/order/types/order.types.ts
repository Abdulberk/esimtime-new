import { OrderStatus, PlanStatus } from '@prisma/client';
import { BulkOrderItemDto } from '../dto/create-bulk-order.dto';

export interface OrderResult {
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
    mayaId: string;
    customerId: number;
    esimId: number;
    planTypeId: string;
    planType?: {
      name: string;
      dataQuotaMb: number;
      validityDays: number;
      countries: string[];
      policyId: string;
      policyName: string;
    };
    status: PlanStatus;
    startTime: Date;
    endTime?: Date;
    dataQuotaBytes: bigint;
    dataBytesRemaining: bigint;
    countriesEnabled: string[];
    price: number;
  };
  esim?: {
    activationCode?: string;
    smdpAddress?: string;
    apn?: string;
  };
  productTemplate?: {
    templateName: string;
    planType?: {
      name: string;
      dataQuotaMb: number;
      validityDays: number;
      countries: string[];
      policyId: string;
      policyName: string;
    };
  };
}

export interface BulkOrderResult {
  success: boolean;
  results: OrderResult[];
  errors?: Array<{
    productId: number;
    error: string;
  }>;
  totalAmount: number;
  processedItems: number;
  invoiceUrl?: string;
  appliedCoupon?: {
    code: string;
    discountAmount: number;
    discountType?: string;
  };
}

export interface CartItem extends BulkOrderItemDto {
  id?: number;
  cartId?: string;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface InvoiceItem {
  description: string;
  startDate: string;
  quantity: number;
  rate: number;
  total: number;
}

export interface BulkPurchaseResponse {
  orders: OrderResult[];
  invoiceUrl?: string;
  totalAmount: number;
  processedItems: number;
  message?: string;
}

export interface UserInvoiceData {
  id: number;
  name: string;
  email: string;
}
