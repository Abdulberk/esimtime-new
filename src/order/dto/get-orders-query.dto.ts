import { IsInt, Min, IsOptional } from 'class-validator';
import { Type } from 'class-transformer';

export class GetOrdersQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Sayfa numarası tam sayı olmalıdır.' })
  @Min(1, { message: 'Sayfa numarası 1 veya daha büyük olmalıdır.' })
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Limit tam sayı olmalıdır.' })
  @Min(1, { message: 'Limit 1 veya daha büyük olmalıdır.' })
  limit?: number = 10;
}
