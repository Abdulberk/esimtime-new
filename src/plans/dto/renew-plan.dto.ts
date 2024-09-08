import { IsNotEmpty, IsString } from 'class-validator';

export class RenewPlanDto {
  @IsNotEmpty({ message: 'ICCID numarası gereklidir.' })
  @IsString({ message: 'ICCID numarası bir string olmalıdır.' })
  iccid: string; 

  @IsNotEmpty({ message: 'Plan ID gereklidir.' })
  @IsString({ message: 'Plan ID bir string olmalıdır.' })
  planId: string; 
}
