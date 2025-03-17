// src/user/dto/send-user-message.dto.ts
import {
  IsNotEmpty,
  IsString,
  IsBoolean,
  IsOptional,
  IsEnum,
} from 'class-validator';

export enum MessagePriority {
  LOW = 'LOW',
  NORMAL = 'NORMAL',
  HIGH = 'HIGH',
}

export class SendUserMessageDto {
  @IsNotEmpty()
  @IsString()
  subject: string;

  @IsNotEmpty()
  @IsString()
  message: string;

  @IsBoolean()
  @IsOptional()
  sendEmail: boolean = true;

  @IsBoolean()
  @IsOptional()
  sendSms: boolean = false;

  @IsBoolean()
  @IsOptional()
  sendInApp: boolean = true;

  @IsEnum(MessagePriority)
  @IsOptional()
  priority: MessagePriority = MessagePriority.NORMAL;
}
