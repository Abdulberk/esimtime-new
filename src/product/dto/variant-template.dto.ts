//src/product/dto/variant-template.dto.ts
import {
  IsString,
  IsNumber,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsBoolean,
  IsArray,
  ValidateNested,
  IsObject,
} from 'class-validator';
import { Type } from 'class-transformer';
import { IsISOAlpha3Constraint } from '../validators/country-validator';
import { Validate } from 'class-validator';
import { PolicyType } from '../constants/traffic-policies.contants';

export enum PlanPriceStrategy {
  PER_GB = 'per_gb', // GB başına fiyatlandırma
  FIXED = 'fixed', // Sabit fiyatlar
}

export enum CountrySelectionMode {
  SPECIFIC = 'specific', // Belirli ülkeler
  REGION = 'region', // Bölgeler
  ALL = 'all', // Tüm ülkeler
}

export class NewGroupDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsString()
  @IsOptional()
  description?: string;
}



export class PlanVariantTemplateDto {
  @IsString()
  @IsNotEmpty()
  templateName: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsArray()
  @IsNumber({}, { each: true })
  dataVariants: number[]; // GB cinsinden varyantlar

  @IsArray()
  @IsNumber({}, { each: true })
  validityVariants: number[]; // Gün cinsinden varyantlar

  @IsEnum(PolicyType)
  policyType: PolicyType; // Trafik politikası tipi

  @IsEnum(PlanPriceStrategy)
  priceStrategy: PlanPriceStrategy; // Fiyatlandırma stratejisi

  @IsNumber()
  @IsOptional()
  basePricePerGb?: number;

  @IsObject()
  @IsOptional()
  gbMultipliers?: Record<string, number>;

  @IsObject()
  @IsOptional()
  validityModifiers?: Record<string, number>;

  @IsObject()
  @IsOptional()
  fixedPrices?: Record<string, Record<string, number>>;

  @IsBoolean()
  @IsOptional()
  updateExisting?: boolean = false;

  @IsString()
  @IsOptional()
  discountGroup?: string;

  @IsBoolean()
  @IsOptional()
  inShowCase?: boolean = true;

  @IsString()
  @IsOptional()
  planDescription?: string;
}

export class ApplyTemplateToCountriesDto {
  @IsString()
  @IsNotEmpty()
  templateId: string;

  @IsEnum(CountrySelectionMode)
  selectionMode: CountrySelectionMode;

  @IsArray()
  @IsOptional()
  @Validate(IsISOAlpha3Constraint, { each: true })
  countries?: string[];

  @IsArray()
  @IsOptional()
  regions?: string[];

  @IsBoolean()
  @IsOptional()
  createProductGroup?: boolean = false;

  @ValidateNested()
  @IsOptional()
  @Type(() => NewGroupDto)
  newGroup?: NewGroupDto;

  @IsBoolean()
  @IsOptional()
  updateExistingProducts?: boolean = false;
}

