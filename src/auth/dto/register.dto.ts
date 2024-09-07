import {
  IsEmail,
  IsNotEmpty,
  IsString,
  MinLength,
  Matches,
  IsMobilePhone,
} from 'class-validator';


export class RegisterDto {
  @IsEmail()
  email: string;

  @IsNotEmpty()
  @IsString()
  @MinLength(8)
  password: string;

  @IsNotEmpty()
  @IsString()
  name: string;

  @IsNotEmpty()
  @IsString()
  @Matches(/^\+\d{1,4}\d{7,15}$/, {
    message:
      'Phone number must start with a + sign, followed by 1 to 4 digits for the country code and 7 to 15 digits for the phone number.',
  })
  phone: string;
}
