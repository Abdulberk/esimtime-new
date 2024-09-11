import { IsBoolean, IsOptional } from 'class-validator';

export class UpdateCommunicationSettingsDto {
  @IsOptional()
  @IsBoolean()
  notifyOn70Percent?: boolean;

  @IsOptional()
  @IsBoolean()
  notifyOn50Percent?: boolean;

  @IsOptional()
  @IsBoolean()
  notifyOn25Percent?: boolean;

  @IsOptional()
  @IsBoolean()
  notifyViaEmail?: boolean;

  @IsOptional()
  @IsBoolean()
  notifyViaSms?: boolean;
}
