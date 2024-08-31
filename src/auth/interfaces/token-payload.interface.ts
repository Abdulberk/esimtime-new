import { Role } from '@prisma/client';
export interface TokenPayload {
  email: string;
  sub: number;
  role: Role;
  iat?: number;
  exp?: number;
  isEmailVerified?: boolean;
}
