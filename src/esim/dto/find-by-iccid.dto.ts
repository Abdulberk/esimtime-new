import { IsString, IsNotEmpty } from 'class-validator';

export class FindEsimByIccidDto {
  @IsString()
  @IsNotEmpty()
  iccid: string;
}
