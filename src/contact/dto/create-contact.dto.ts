// src/contact/dto/create-contact.dto.ts
import {
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
  MinLength,
} from 'class-validator';
import { ContactReason } from '../enums/contact.enum';

export class CreateContactDto {
  @IsString()
  @MinLength(2)
  firstName: string;

  @IsString()
  @MinLength(2)
  lastName: string;

  @IsEmail()
  email: string;

  @IsString()
  @IsOptional()
  phone?: string;

  @IsEnum(ContactReason)
  contactReason: ContactReason;

  @IsString()
  @IsOptional()
  orderNumber?: string;

  @IsString()
  @MinLength(5)
  subject: string;

  @IsString()
  @MinLength(20)
  message: string;
}
