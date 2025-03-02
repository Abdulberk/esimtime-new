import {
  IsString,
  IsEnum,
  IsNumber,
  IsOptional,
  IsDateString,
  IsPositive,
  Min,
  Max,
  IsBoolean,
} from 'class-validator';
import { DiscountType } from '@prisma/client';

export class CreateCouponDto {
  @IsString()
  code: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsEnum(DiscountType)
  discountType: DiscountType;

  @IsNumber()
  @IsPositive()
  discountAmount: number;

  @IsOptional()
  @IsNumber()
  @IsPositive()
  minOrderAmount?: number;

  @IsOptional()
  @IsNumber()
  @IsPositive()
  maxDiscount?: number;

  @IsDateString()
  startDate: string;

  @IsDateString()
  endDate: string;

  @IsOptional()
  @IsNumber()
  @IsPositive()
  usageLimit?: number;

  @IsOptional()
  @IsNumber()
  @IsPositive()
  userUsageLimit?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean = true;
}
