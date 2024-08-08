import {
  IsString,
  IsInt,
  IsArray,
  IsNumber,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsBoolean,
} from 'class-validator';
import { TemplateGroup } from '@prisma/client';
import { IsValidPrice } from '../validators/price-validators';
export class CreateProductTemplateDTO {
  @IsString()
  @IsNotEmpty()
  templateName: string;

  @IsEnum(TemplateGroup)
  @IsNotEmpty()
  templateGroup: TemplateGroup;

  @IsArray()
  @IsNotEmpty()
  validCountries: string[]; 

  @IsValidPrice({ message: 'Price must be a valid decimal' })
  @IsNotEmpty()
  price: number;

  @IsNumber()
  @IsNotEmpty()
  validityDays: number;

  @IsNumber()
  @IsNotEmpty()
  trafficPolicyId: number;

  @IsNumber()
  @IsOptional()
  maxDataAllowance: number;

  @IsString()
  @IsOptional()
  region: string;

  @IsBoolean()
  @IsOptional()
  inShowcase: boolean;
}
