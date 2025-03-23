// products/dto/add-plans-to-group.dto.ts
import { IsArray, IsNotEmpty, IsNumber } from 'class-validator';

export class AddPlansToGroupDto {
  @IsArray()
  @IsNotEmpty()
  @IsNumber({}, { each: true })
  planIds: number[];
}
