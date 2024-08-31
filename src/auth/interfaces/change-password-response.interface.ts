import { User } from '@prisma/client';

export interface ChangePasswordResponse {
  message: string;
  user: Partial<User>;
}
