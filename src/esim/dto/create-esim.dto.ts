import { IsString, IsNotEmpty, IsEnum, IsOptional } from 'class-validator';

export class CreateEsimDto {
  @IsString()
  @IsNotEmpty()
  tag: string;

  @IsString()
  @IsNotEmpty()
  region: string;

  @IsString()
  @IsOptional()
  customer_id?: string;
}
