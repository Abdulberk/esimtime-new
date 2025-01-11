// src/payment/crypto/dto/create-payment.dto.ts
import { IsNumber, IsEnum, IsString, IsOptional, Min } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { CryptoCurrency } from '../constants';

export class CreatePaymentDto {
  @ApiProperty({ description: 'Amount in crypto', minimum: 0 })
  @IsNumber()
  @Min(0)
  amount: number;

  @ApiProperty({ enum: CryptoCurrency, description: 'Cryptocurrency type' })
  @IsEnum(CryptoCurrency)
  currency: CryptoCurrency;

  @ApiProperty({ required: false, description: 'Payment description' })
  @IsString()
  @IsOptional()
  description?: string;
}
