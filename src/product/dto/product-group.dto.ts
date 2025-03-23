// products/dto/product-group.dto.ts
import { IsString, IsNotEmpty, IsOptional, IsBoolean } from 'class-validator';

export class CreateProductGroupDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsBoolean()
  @IsNotEmpty()
  isRegional: boolean;

  @IsString()
  @IsOptional()
  regionCode?: string;
}

export class UpdateProductGroupDto {
  @IsString()
  @IsOptional()
  name?: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsBoolean()
  @IsOptional()
  isRegional?: boolean;

  @IsString()
  @IsOptional()
  regionCode?: string;
}
