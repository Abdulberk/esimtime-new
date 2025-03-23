// products/dto/bulk-pricing.dto.ts
import {
  IsArray,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsBoolean,
} from 'class-validator';
import { IsValidPrice } from '../validators/price-validators';

export enum PriceOperation {
  ADD = 'add',
  SUBTRACT = 'subtract',
  SET = 'set',
}

export class BulkFixedPriceUpdateDto {
  @IsArray()
  @IsNotEmpty()
  @IsNumber({}, { each: true })
  productIds: number[];

  @IsValidPrice({ message: 'Amount must be a valid decimal' })
  @IsNotEmpty()
  amount: number;

  @IsEnum(PriceOperation)
  @IsNotEmpty()
  operation: PriceOperation;
}

export class BulkPercentagePriceUpdateDto {
  @IsArray()
  @IsNotEmpty()
  @IsNumber({}, { each: true })
  productIds: number[];

  @IsNumber()
  @IsNotEmpty()
  percentage: number;
}

export class BulkStatusUpdateDto {
  @IsArray()
  @IsNotEmpty()
  @IsNumber({}, { each: true })
  productIds: number[];

  @IsBoolean()
  @IsNotEmpty()
  status: boolean;
}
