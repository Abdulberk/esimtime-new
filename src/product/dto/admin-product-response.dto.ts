import { ProductTemplate } from '@prisma/client';

export class PaginatedProductsResponseDto {
  data: ProductTemplate[];
  meta: {
    total: number;
    page: number;
    limit: number;
    lastPage: number;
  };
}
