// src/policy/dto/policy-query.dto.ts
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional } from 'class-validator';
import { PolicyType } from '@prisma/client';

export class PolicyQueryDto {
  @ApiProperty({
    enum: PolicyType,
    description: 'Type of the policy',
  })
  @IsEnum(PolicyType)
  type: PolicyType;

  @ApiPropertyOptional({
    enum: ['en', 'tr'],
    default: 'en',
    description: 'Language of the policy content',
  })
  @IsOptional()
  @IsEnum(['en', 'tr'])
  locale?: string = 'en';
}
