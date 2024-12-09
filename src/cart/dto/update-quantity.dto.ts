import { IsNumber, Min } from 'class-validator';

export class UpdateQuantityDto {
  @IsNumber()
  productId: number;

  @IsNumber()
  @Min(0)
  quantity: number;
}
