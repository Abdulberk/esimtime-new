import { IsString, IsNotEmpty } from 'class-validator';

export class SendSMSDto {
  @IsString()
  @IsNotEmpty()
  iccid: string;

  @IsString()
  @IsNotEmpty()
  senderMsisdn: string;

  @IsString()
  @IsNotEmpty()
  message: string;
}
