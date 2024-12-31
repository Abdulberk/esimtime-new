// src/policy/dto/update-policy.dto.ts
import { OmitType } from '@nestjs/swagger';
import { CreatePolicyDto } from './create-policy.dto';

export class UpdatePolicyDto extends OmitType(CreatePolicyDto, [
  'type',
] as const) {}
