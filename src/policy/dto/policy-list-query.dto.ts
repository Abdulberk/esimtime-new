// src/policy/dto/policy-list-query.dto.ts
import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional } from 'class-validator';

export class PolicyListQueryDto {
  @ApiPropertyOptional({
    enum: ['en', 'tr'],
    default: 'en',
    description: 'Language of the policy content',
  })
  @IsOptional()
  @IsEnum(['en', 'tr'])
  locale?: string = 'en';
}
