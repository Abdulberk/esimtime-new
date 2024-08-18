import { Customer, User } from '@prisma/client';

export interface RegisterResponse {
  user: Partial<User>;
  customer: Customer;
}
