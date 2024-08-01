import { Injectable, HttpException, HttpStatus } from '@nestjs/common';
import { DatabaseService } from 'src/database/database.service';
import axios from 'axios';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class PlansService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly configService: ConfigService,
  ) {}

  async purchasePlan(
    userId: number,
    planTypeId: string,
    amount: number,
    createEsim: boolean,
    esimDetails: { region: string; tag?: string },
    existingEsimIccid?: string,
  ) {
    return { dummyMessage: 'Plan purchased successfully' };
  }

  async getAccountBalance(userId: number): Promise<number> {
    const user = await this.databaseService.client.user.findUnique({
      where: { id: userId },
      select: { balance: true },
      cacheStrategy: { ttl: 60 },
    });

    if (!user || !user.balance) {
      throw new HttpException(
        'User or balance not found',
        HttpStatus.NOT_FOUND,
      );
    }

    return user.balance.balance;
  }
}
