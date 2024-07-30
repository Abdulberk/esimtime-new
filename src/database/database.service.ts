import { Injectable, OnModuleInit } from '@nestjs/common';
import prisma from '../prisma.client';

@Injectable()
export class DatabaseService implements OnModuleInit {
  async onModuleInit() {
    await prisma.$connect();
  }

  get client() {
    return prisma;
  }
}
