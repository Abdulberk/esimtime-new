import { PolicyType } from '@prisma/client';

// src/policy/interfaces/policy.interface.ts
export interface PolicyResponse {
  id: string;
  type: PolicyType;
  version: string;
  content: string;
  title: string;
  lastUpdated: Date;
}
