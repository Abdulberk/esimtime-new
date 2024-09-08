import {
  IsString,
  IsNumber,
  IsNotEmpty,
  IsOptional,
  IsDateString,
  IsBoolean,
} from 'class-validator';

export class PurchasePlanDTO {
  @IsString()
  @IsNotEmpty()
  planTypeId: string;

  @IsNumber()
  @IsNotEmpty()
  amount: number;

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
}
