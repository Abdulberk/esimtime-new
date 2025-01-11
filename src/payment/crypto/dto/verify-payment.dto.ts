// src/payment/crypto/dto/verify-payment.dto.ts
import { IsString, IsNumber } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class VerifyPaymentDto {
  @ApiProperty({ description: 'Payment ID' })
  @IsNumber()
  paymentId: number;

  @ApiProperty({ description: 'Transaction hash' })
  @IsString()
  transactionHash: string;
}
