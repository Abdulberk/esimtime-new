import {
  IsString,
  IsNumber,
  IsEnum,
  IsOptional,
  IsBoolean,
  IsArray,
} from 'class-validator';
import { TemplateGroup } from '@prisma/client';
import { IsValidPrice } from '../validators/price-validators';

export class UpdateProductTemplateDto {
  @IsOptional()
  @IsString()
  templateName?: string;

  @IsOptional()
  @IsEnum(TemplateGroup)
  templateGroup?: TemplateGroup;

  @IsOptional()
  @IsArray()
  validCountry?: string[];

  @IsOptional()
  @IsValidPrice({ message: 'Price must be a valid decimal' })
  price?: number;

  @IsOptional()
  @IsNumber()
  validityDays?: number;

  @IsOptional()
  @IsNumber()
  trafficPolicyId?: number;

  @IsOptional()
  @IsNumber()
  maxDataAllowance?: number;

  @IsOptional()
  @IsString()
  region?: string;

  @IsOptional()
  @IsBoolean()
  inShowCase?: boolean;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  primaryImageUrl?: string;
}
