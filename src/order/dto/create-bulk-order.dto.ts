// src/order/dto/create-bulk-order.dto.ts
import { OrderStatus, PlanStatus } from '@prisma/client';
import {
  IsNumber,
  IsArray,
  ValidateNested,
  IsString,
  IsOptional,
  IsEnum,
} from 'class-validator';
import { Type } from 'class-transformer';

export enum PaymentMethod {
  CARD = 'card',
  BALANCE = 'balance',
}

export class AppliedCouponDto {
  @IsString()
  code: string;

  @IsString()
  @IsOptional()
  discountType?: string;

  @IsNumber()
  discountAmount: number;
}

export class BulkOrderItemDto {
  @IsNumber()
  productId: number;

  @IsNumber()
  quantity: number;

  @IsString()
  name: string;

  @IsNumber()
  price: number;

  @IsString()
  @IsOptional()
  region?: string;
}

export class CreateBulkOrderDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BulkOrderItemDto)
  items: BulkOrderItemDto[];

  @IsNumber()
  userId: number;

  @IsEnum(PaymentMethod)
  @IsOptional()
  paymentMethod?: PaymentMethod = PaymentMethod.BALANCE;

  @IsOptional()
  @ValidateNested()
  @Type(() => AppliedCouponDto)
  appliedCoupon?: AppliedCouponDto;
}
