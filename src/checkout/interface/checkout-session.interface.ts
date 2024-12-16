import { OrderStatus } from '@prisma/client';
import { CheckoutStatus } from '../enums/checkout-status.enum';

export interface CheckoutSession {
  id: string;
  userId: number;
  cartId: string;
  status: CheckoutStatus;
  idempotencyKey: string;
  createdAt: Date;
  expiresAt: Date;
  totalAmount: number;
  itemCount: number;
  orderStatus?: OrderStatus;
}
