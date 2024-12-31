// src/policy/dto/create-policy.dto.ts
import { ApiProperty } from '@nestjs/swagger';
import {
  IsEnum,
  IsString,
  IsNotEmpty,
  MinLength,
  MaxLength,
  Matches,
} from 'class-validator';
import { PolicyType } from '@prisma/client';

export class CreatePolicyDto {
  @ApiProperty({
    enum: PolicyType,
    description: 'Type of the policy',
    example: PolicyType.TERMS,
  })
  @IsEnum(PolicyType)
  @IsNotEmpty()
  type: PolicyType;

  @ApiProperty({
    description: 'English content of the policy',
    example: '<h1>Terms of Service</h1><p>Welcome to EsimTime...</p>',
    minLength: 100,
  })
  @IsString()
  @IsNotEmpty()
  @MinLength(100)
  contentEn: string;

  @ApiProperty({
    description: 'Turkish content of the policy',
    example: "<h1>Kullanım Koşulları</h1><p>EsimTime'a hoş geldiniz...</p>",
    minLength: 100,
  })
  @IsString()
  @IsNotEmpty()
  @MinLength(100)
  contentTr: string;

  @ApiProperty({
    description: 'English title of the policy',
    example: 'Terms of Service',
    minLength: 3,
    maxLength: 100,
  })
  @IsString()
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(100)
  titleEn: string;

  @ApiProperty({
    description: 'Turkish title of the policy',
    example: 'Kullanım Koşulları',
    minLength: 3,
    maxLength: 100,
  })
  @IsString()
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(100)
  titleTr: string;

  @ApiProperty({
    description: 'Version number of the policy (semver)',
    example: '1.0.0',
    pattern: '^\\d+\\.\\d+\\.\\d+$',
  })
  @IsString()
  @IsNotEmpty()
  @Matches(/^\d+\.\d+\.\d+$/, {
    message: 'Version must be in semver format (e.g., 1.0.0)',
  })
  version: string;
}
