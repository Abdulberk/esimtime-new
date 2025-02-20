// src/esim/dto/update-esim.dto.ts
import { IsString, IsOptional, IsEnum } from 'class-validator';

export enum NetworkStatus {
  ENABLED = 'enabled',
  DISABLED = 'disabled',
}

export class UpdateEsimDto {
  @IsEnum(NetworkStatus)
  @IsOptional()
  network_status?: NetworkStatus;

  @IsString()
  @IsOptional()
  tag?: string;
}
