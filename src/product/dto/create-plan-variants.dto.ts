// products/dto/create-plan-variants.dto.ts
import {
  IsString,
  IsNumber,
  IsNotEmpty,
  IsOptional,
  IsBoolean,
  IsArray,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { IsISOAlpha3Constraint } from '../validators/country-validator';
import { Validate } from 'class-validator';
import { IsValidPrice } from '../validators/price-validators';

export class ValidityModifiersDto {
  @IsNumber()
  @IsOptional()
  '5'?: number;

  @IsNumber()
  @IsOptional()
  '10'?: number;

  @IsNumber()
  @IsOptional()
  '15'?: number;

  @IsNumber()
  @IsOptional()
  '30'?: number;
}

export class CreatePlanVariantsDto {
  @IsString()
  @IsNotEmpty()
  @Validate(IsISOAlpha3Constraint)
  countryCode: string;

  @IsString()
  @IsNotEmpty()
  countryName: string;

  @IsArray()
  @IsNotEmpty()
  @IsNumber({}, { each: true })
  dataVariants: number[];

  @IsArray()
  @IsNotEmpty()
  @IsNumber({}, { each: true })
  validityVariants: number[];

  @IsValidPrice({ message: 'Base price per GB must be a valid decimal' })
  @IsNotEmpty()
  basePriceGb: number;

  @ValidateNested()
  @IsNotEmpty()
  @Type(() => ValidityModifiersDto)
  validityModifiers: ValidityModifiersDto;

  @IsNumber()
  @IsOptional()
  groupId?: number;

  @IsBoolean()
  @IsOptional()
  inShowCase?: boolean = true;
}
