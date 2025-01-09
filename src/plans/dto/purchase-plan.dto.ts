import {
  IsString,
  IsNumber,
  IsNotEmpty,
  IsOptional,
  IsDateString,
  IsBoolean,
  IsEnum,
} from 'class-validator';

export class PurchasePlanDTO {
  @IsNumber()
  @IsNotEmpty()
  productId: number;

  @IsBoolean()
  @IsNotEmpty()
  createEsim: boolean;

  @IsOptional()
  @IsString()
  existingEsimIccid?: string;

  @IsOptional()
  esimDetails?: {
    region: string;
    tag?: string;
    customer_id?: string;
  };

  @IsOptional()
  @IsDateString()
  start_time?: string;

  @IsOptional()
  @IsBoolean()
  autoRecharge?: boolean;

  @IsNotEmpty()
  @IsEnum(['balance', 'card'])
  paymentMethod: 'balance' | 'card';
}
