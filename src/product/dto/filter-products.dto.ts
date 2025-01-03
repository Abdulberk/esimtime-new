import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Validate,
} from 'class-validator';
import { IsISOAlpha3Constraint } from '../validators/country-validator';
import { TemplateType } from '../interfaces/filter-products.interface';

export enum Validity {
  FIVE_DAYS = '5d',
  TEN_DAYS = '10d',
  FIFTEEN_DAYS = '15d',
  THIRTY_DAYS = '30d',
}

export class FilterProductDTO {
  @IsEnum(TemplateType)
  @IsNotEmpty()
  type: TemplateType;

  @IsOptional()
  @IsString()
  region?: string;

  @IsOptional()
  @IsInt()
  quota?: number;

  @IsOptional()
  @IsString()
  @Validate(IsISOAlpha3Constraint)
  country?: string;

  @IsOptional()
  @IsEnum(Validity)
  validity?: Validity;
}
