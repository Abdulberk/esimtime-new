import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  Validate,
} from 'class-validator';
import { IsISOAlpha3Constraint } from '../validators/country-validator';
import { TemplateType } from '../interfaces/filter-products.interface';

export class FilterProductDTO {
  @IsEnum(TemplateType)
  @IsNotEmpty()
  type: TemplateType;

  @IsOptional()
  @IsString()
  region?: string;

  @IsOptional()
  @IsString()
  @Validate(IsISOAlpha3Constraint)
  country?: string;
}
