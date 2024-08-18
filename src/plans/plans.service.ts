import { Injectable, HttpException, HttpStatus } from '@nestjs/common';
import { DatabaseService } from 'src/database/database.service';
import axios from 'axios';
import { ConfigService } from '@nestjs/config';
import { SchedulerService } from 'src/scheduler/scheduler.service';
import { EsimState, PlanStatus } from '@prisma/client';
import { EsimResponse } from './interfaces/esim-response.interface';
import { PlanResponse } from './interfaces/plan-response.interface';

interface CreateEsim {
  iccid: string;
  uid: string;
  status: string;
  id: number;
}

@Injectable()
export class PlansService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly configService: ConfigService,
    private readonly schedulerService: SchedulerService,
  ) {}

  async purchasePlan(
    userId: number,
    planTypeId: string,
    amount: number,
    createEsim: boolean,
    esimDetails: { region: string; tag?: string; customer_id?: string },
    existingEsimIccid?: string,
    start_time?: string,
  ) {
    if (esimDetails?.customer_id) {
      await this.validateCustomer(esimDetails?.customer_id);
    }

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

    let esim: CreateEsim;
    if (createEsim) {
      const esimResponse = await axios.post(
        'https://api.maya.net/connectivity/v1/esim',
        {
          region: esimDetails.region,
          tag: esimDetails.tag,
          customer_id: esimDetails.customer_id,
        },
        {
          headers: {
            Authorization: this.configService.get<string>('MAYA_AUTH_TOKEN'),
            'Content-Type': 'application/json',
          },
        },
      );

      if (esimResponse.status !== 201) {
        throw new HttpException(
          `eSIM oluşturulamadı: ${esimResponse.data.message}`,
          HttpStatus.BAD_REQUEST,
        );
      }

      const esimData: EsimResponse = esimResponse.data;

      esim = await this.databaseService.client.esim.create({
        data: {
          customer: { connect: { mayaId: esimData?.esim?.customer_id } },
          iccid: esimData?.esim?.iccid,
          uid: esimData?.esim?.uid,
          status: esimData?.esim?.state,
          user: { connect: { id: userId } },
          serviceStatus: esimData?.esim?.service_status,
          networkStatus: esimData?.esim?.network_status,
          activationCode: esimData?.esim?.activation_code,
          apn: esimData?.esim?.apn,
          tag: esimData?.esim?.tag,
          manualCode: esimData?.esim?.manual_code,
          autoApn: esimData?.esim?.auto_apn,
          smdpAddress: esimData?.esim?.smdp_address,
          dateAssigned: esimData?.esim?.date_assigned,
          region: esimData?.esim_region,
        },
      });
    } else if (existingEsimIccid) {
      try {
        const esimResponse = await axios.get(
          `https://api.maya.net/connectivity/v1/esim/${existingEsimIccid}`,
          {
            headers: {
              Authorization: this.configService.get<string>('MAYA_AUTH_TOKEN'),
              'Content-Type': 'application/json',
            },
          },
        );

        if (esimResponse.status !== 200) {
          throw new HttpException(
            `eSIM doğrulanamadı: ${esimResponse.data.message}`,
            HttpStatus.BAD_REQUEST,
          );
        }

        const esimData = esimResponse.data.esim;

        esim = await this.databaseService.client.esim.upsert({
          where: { iccid: existingEsimIccid },
          update: {
            status: EsimState.RELEASED,
            uid: esimData.uid,
            user: { connect: { id: userId } },
          },
          create: {
            customer: { connect: { mayaId: esimData?.customer_id } },
            status: EsimState.RELEASED,
            iccid: esimData.iccid,
            uid: esimData.uid,
            user: { connect: { id: userId } },
          },
        });
      } catch (error) {
        throw new HttpException(
          `eSIM doğrulanamadı: ${error.response?.data?.message || error.message}`,
          HttpStatus.BAD_REQUEST,
        );
      }
    } else {
      throw new HttpException(
        'eSIM oluşturulması veya mevcut eSIM sağlanması gerekiyor.',
        HttpStatus.BAD_REQUEST,
      );
    }

    if (start_time) {
      const cronTime = new Date(start_time);
      this.schedulerService.addCronJob(
        `activate-plan-${userId}-${esim.iccid}`,
        cronTime,
        async () => {
          await this.activatePlan(
            esim,
            planTypeId,
            userId,
            amount,
            esimDetails?.customer_id,
          );
        },
      );

      return {
        esim,
        cronTime,
        plan: {
          planType: planTypeData,
          amount,
          start_time,
          status: PlanStatus.SCHEDULED,
        },
      };
    } else {
      return await this.activatePlan(
        esim,
        planTypeId,
        userId,
        amount,
        esimDetails?.customer_id,
      );
    }
  }

  private async activatePlan(
    esim: CreateEsim,
    planTypeId: string,
    userId: number,
    amount: number,
    customer_id: string,
  ) {
    try {
      const planResponse = await axios.post(
        `https://api.maya.net/connectivity/v1/esim/${esim.iccid}/plan/${planTypeId}`,
        {},
        {
          headers: {
            Authorization: this.configService.get<string>('MAYA_AUTH_TOKEN'),
            'Content-Type': 'application/json',
          },
        },
      );

      if (planResponse.status !== 201) {
        throw new HttpException(
          `Plan eklenemedi: ${planResponse.data.message}`,
          HttpStatus.BAD_REQUEST,
        );
      }

      const planData: PlanResponse = planResponse?.data;
      console.log(planData)

      const dataQuotaBytes = BigInt(planData.plan.data_quota_bytes);
      const dataBytesRemaining = BigInt(planData.plan.data_bytes_remaining);

      const plan = await this.databaseService.client.plan.create({
        data: {
          mayaId: planData.plan.id,
          user: { connect: { id: userId } },
          esim: { connect: { id: esim.id } },
          planType: { connect: { id: planTypeId } },
          status: 'ACTIVE',
          customer: { connect: { mayaId: customer_id } },
          startTime: new Date(planData.plan.start_time),
          networkStatus: planData.plan.network_status,
          dataQuotaBytes: dataQuotaBytes,
          dataBytesRemaining: dataBytesRemaining,
          countriesEnabled: planData.plan.countries_enabled,
        },
      });

      const updatedUser = await this.databaseService.client.user.update({
        where: { id: userId },
        data: { balance: { update: { balance: { decrement: amount } } } },
        include: { balance: true },
      });

      return {
        planId: plan.id,
        userId: plan.userId,
        esimId: plan.esimId,
        planTypeId: plan.planTypeId,
        status: plan.status,
        balance: updatedUser.balance?.balance,
        startTime: plan.startTime,
        networkStatus: plan.networkStatus,
        dataQuotaBytes: plan.dataQuotaBytes,
        dataBytesRemaining: plan.dataBytesRemaining,
        countriesEnabled: plan.countriesEnabled,
        message: 'Plan successfully purchased and eSIM created.',
      };
    } catch (error) {
      throw new HttpException(
        `Plan eklenemedi: ${error.response?.data?.message || error.message}`,
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  private async validateCustomer(customerId: string) {
    try {
      const response = await axios.get(
        `https://api.maya.net/connectivity/v1/customer/${customerId}`,
        {
          headers: {
            Authorization: this.configService.get<string>('MAYA_AUTH_TOKEN'),
            'Content-Type': 'application/json',
          },
        },
      );

      if (response.status !== 200) {
        throw new HttpException('Customer not found', HttpStatus.NOT_FOUND);
      }
    } catch (error) {
      throw new HttpException(
        `Customer validation failed: ${error.response?.data?.message || error.message}`,
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  async getAccountBalance(userId: number): Promise<number> {
    const user = await this.databaseService.client.user.findUnique({
      where: { id: userId },
      select: { balance: true },
    });

    console.log(user);
    if (!user || !user.balance) {
      throw new HttpException(
        'User or balance not found',
        HttpStatus.NOT_FOUND,
      );
    }

    return user.balance.balance;
  }
}
