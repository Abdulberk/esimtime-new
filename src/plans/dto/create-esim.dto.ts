import { IsString, IsNotEmpty, IsOptional } from 'class-validator';

export class CreateEsimDto {
  @IsString()
  @IsNotEmpty()
  region: string;

  @IsString()
  @IsOptional()
  tag?: string;

  @IsString()
  @IsOptional()
  customer_id?: string;
}
