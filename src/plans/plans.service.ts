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
    const user = await this.databaseService.client.user.findUnique({
      where: { id: userId },
      include: { balance: true, esims: true },
    });

    if (user.balance?.balance < amount) {
      throw new HttpException('Yetersiz bakiye', HttpStatus.BAD_REQUEST);
    }

    if (createEsim && existingEsimIccid) {
      throw new HttpException(
        'Hem existingEsimIccid hem de createEsim parametreleri aynı anda sağlanamaz.',
        HttpStatus.BAD_REQUEST,
      );
    }


    let planTypeData;
    try {
      const planTypeResponse = await axios.get(
        `https://api.maya.net/connectivity/v1/plan-type/${planTypeId}`,
        {
          headers: {
            Authorization: this.configService.get<string>('MAYA_AUTH_TOKEN'),
            'Content-Type': 'application/json',
          },
        },
      );

      if (planTypeResponse.status !== 200) {
        throw new HttpException(
          `Plan Type doğrulanamadı: ${planTypeResponse.data.message}`,
          HttpStatus.BAD_REQUEST,
        );
      }

      planTypeData = planTypeResponse.data.plan_type;
      console.log(planTypeData);

      await this.databaseService.client.planType.upsert({
        where: { id: planTypeId },
        update: {
          name: planTypeData.name,
          dataQuotaMb: planTypeData.data_quota_mb,
          validityDays: planTypeData.validity_days,
          countries: planTypeData.countries_enabled,
          policyId: planTypeData.policy_id,
        },
        create: {
          id: planTypeId,
          name: planTypeData.name,
          dataQuotaMb: planTypeData.data_quota_mb,
          validityDays: planTypeData.validity_days,
          countries: planTypeData.countries_enabled,
          policyId: planTypeData.policy_id,
        },
      });
    } catch (error) {
      throw new HttpException(
        `Plan Type doğrulanamadı: ${error.response?.data?.message || error.message}`,
        HttpStatus.BAD_REQUEST,
      );
    
   
  }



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
