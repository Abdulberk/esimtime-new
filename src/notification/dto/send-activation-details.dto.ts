// src/notification/dto/send-activation-details.dto.ts
import { IsEmail, IsString, IsNotEmpty, IsOptional } from 'class-validator';

export class SendActivationDetailsDto {
  @IsEmail()
  @IsOptional()
  email?: string;

  @IsString()
  @IsNotEmpty()
  activationCode: string;

  @IsString()
  @IsNotEmpty()
  smdpAddress: string;

}
