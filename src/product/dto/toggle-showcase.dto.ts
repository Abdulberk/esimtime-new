import { IsArray, IsInt, ArrayNotEmpty, ArrayUnique } from 'class-validator';


export class ToggleShowcaseDTO {

  @IsArray({ message: 'Product IDs must be provided as an array.' })
  @ArrayNotEmpty({ message: 'Product IDs array cannot be empty.' })
  @IsInt({ each: true, message: 'Each Product ID must be an integer.' })
  @ArrayUnique({ message: 'Duplicate Product IDs are not allowed.' })
  productIds: number[];
}
