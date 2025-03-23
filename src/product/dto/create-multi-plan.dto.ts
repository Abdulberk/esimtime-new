// products/dto/create-multi-plan.dto.ts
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
import { IsValidPrice } from '../validators/price-validators';
import { PriceAdjustmentStrategy } from './price-adjustment-strategy.enum';
import { PolicyType } from '../constants/traffic-policies.contants';

export enum CountryMode {
  SPECIFIC = 'specific',
  ALL = 'all',
}

export enum GroupType {
  LOCAL = 'local',
  GROUP = 'group',
  BOTH = 'both',
}

export class NewGroupDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsString()
  @IsOptional()
  description: string;
}

export class CreateMultiPlanDto {
  @IsString()
  @IsNotEmpty()
  templateName: string;

/*   @IsNumber()
  @IsNotEmpty()
  trafficPolicyId: number;

  @IsNumber()
  @IsNotEmpty()
  maxDataAllowance: number; */

  @IsEnum(CountryMode)
  @IsNotEmpty()
  countryMode: CountryMode;

  @IsArray()
  @IsOptional()
  countries?: string[];

  @IsEnum(GroupType)
  @IsNotEmpty()
  groupType: GroupType;

  @IsNumber()
  @IsOptional()
  groupId?: number;

  @ValidateNested()
  @IsOptional()
  @Type(() => NewGroupDto)
  newGroup?: NewGroupDto;

  @IsArray()
  @IsNotEmpty()
  @IsNumber({}, { each: true })
  validityOptions: number[];

  @IsValidPrice({ message: 'Base price must be a valid decimal' })
  @IsNotEmpty()
  basePrice: number;

  @IsString()
  @IsOptional()
  description?: string;

  @IsBoolean()
  @IsOptional()
  inShowCase: boolean = true;

  @IsEnum(PriceAdjustmentStrategy)
  @IsOptional()
  priceAdjustmentStrategy?: PriceAdjustmentStrategy =
    PriceAdjustmentStrategy.PREDEFINED;

  // LINEAR strateji için, günlük fiyat artış miktarı
  @IsNumber()
  @IsOptional()
  dailyPriceIncrement?: number;

  // Referans gün (örneğin 10 günlük baz fiyat için 10)
  @IsNumber()
  @IsOptional()
  referenceDay?: number = 10;

  // CUSTOM strateji için, her süreye özel fiyat ayarlaması
  @IsObject()
  @IsOptional()
  customPriceAdjustments?: Record<string, number>; // Örn: {"7": -0.5, "14": 0.5, "21": 1.5}

  @IsArray()
  @IsOptional()
  @IsNumber({}, { each: true })
  dataVariants?: number[];

  @IsObject()
  @IsOptional()
  gbPriceMultipliers?: Record<string, number>; // Örn: {"3": 2.5, "5": 4.0, "10": 7.5}

  @IsEnum(PolicyType)
  @IsOptional()
  policyType?: PolicyType = PolicyType.LIMIT;

  
}
