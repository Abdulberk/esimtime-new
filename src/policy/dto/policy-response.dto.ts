// src/policy/dto/policy-response.dto.ts
import { ApiProperty } from '@nestjs/swagger';
import { PolicyType } from '@prisma/client';

export class PolicyResponseDto {
  @ApiProperty({
    description: 'Unique identifier of the policy',
    example: 'cl8f9x7zj0000qwer1234',
  })
  id: string;

  @ApiProperty({
    enum: PolicyType,
    description: 'Type of the policy',
    example: PolicyType.TERMS,
  })
  type: PolicyType;

  @ApiProperty({
    description: 'Version number of the policy',
    example: '1.0.0',
  })
  version: string;

  @ApiProperty({
    description: 'Content of the policy in requested language',
    example: '<h1>Terms of Service</h1><p>Welcome to EsimTime...</p>',
  })
  content: string;

  @ApiProperty({
    description: 'Title of the policy in requested language',
    example: 'Terms of Service',
  })
  title: string;

  @ApiProperty({
    description: 'Last update date of the policy',
    example: '2024-04-14T12:00:00Z',
  })
  lastUpdated: Date;
}
