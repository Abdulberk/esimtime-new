import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Length,
} from 'class-validator';
import { AtLeastOneField } from '../validators/any-of.validator';

export class CreateCustomerDto {
  @IsOptional()
  @IsString()
  firstName?: string;

  @IsOptional()
  @IsString()
  lastName?: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsString()
  country?: string;

  @IsOptional()
  @Matches(/^\+[1-9]\d{1,14}$/)
  phoneMobile?: string;

  @IsOptional()
  @IsString()
  orgName?: string;

  @IsOptional()
  @IsString()
  orgUrl?: string;

  @IsOptional()
  @IsString()
  tag?: string;

  @AtLeastOneField(
    [
      'firstName',
      'lastName',
      'email',
      'country',
      'phoneMobile',
      'orgName',
      'orgUrl',
      'tag',
    ],
    { message: 'En az bir alan doldurulmalıdır.' },
  )
  dummyField?: any;
}
