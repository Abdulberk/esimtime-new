import { Injectable, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { DatabaseService } from 'src/database/database.service';
import axios from 'axios';
import { ConfigService } from '@nestjs/config';
import { SchedulerService } from 'src/scheduler/scheduler.service';
import { EsimState, Plan, PlanStatus } from '@prisma/client';
import { Esim, EsimResponse } from './interfaces/esim-response.interface';
import { PlanResponse } from './interfaces/plan-response.interface';
import { Cron, CronExpression } from '@nestjs/schedule';

interface CreateEsim {
  iccid: string;
  uid: string;
  status: string;
  id: number;
}

@Injectable()
export class PlansService {
  private readonly logger = new Logger(PlansService.name);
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
    await this.validateInput(
      userId,
      amount,
      createEsim,
      existingEsimIccid,
      esimDetails,
    );

    const planTypeData = await this.fetchPlanType(planTypeId);

    const esim = await this.handleEsimCreationOrUpdate(
      createEsim,
      existingEsimIccid,
      userId,
      esimDetails,
    );

    if (start_time) {
      return this.schedulePlanActivation(
        esim,
        planTypeId,
        userId,
        amount,
        esimDetails.customer_id,
        start_time,
        planTypeData,
      );
    } else {
      return this.activatePlan(
        esim,
        planTypeId,
        userId,
        amount,
        esimDetails.customer_id,
      );
    }
  }

  private async validateInput(
    userId: number,
    amount: number,
    createEsim: boolean,
    existingEsimIccid?: string,
    esimDetails?: { customer_id?: string },
  ) {
    if (esimDetails?.customer_id) {
      await this.validateCustomer(esimDetails.customer_id);
    }

    const user = await this.databaseService.client.user.findUnique({
      where: { id: userId },
      include: { balance: true },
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
  }

  private async fetchPlanType(planTypeId: string) {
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

      const planTypeData = planTypeResponse.data.plan_type;

      await this.databaseService.client.planType.upsert({
        where: { id: planTypeId },
        update: this.mapPlanTypeData(planTypeData),
        create: { id: planTypeId, ...this.mapPlanTypeData(planTypeData) },
      });

      return planTypeData;
    } catch (error) {
      this.logger.error('Error in fetchPlanType:', error.message);
      throw new HttpException(
        `Plan Type doğrulanamadı: ${error.response?.data?.message || error.message}`,
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  private mapPlanTypeData(planTypeData: any) {
    return {
      name: planTypeData.name,
      dataQuotaMb: planTypeData.data_quota_mb,
      validityDays: planTypeData.validity_days,
      countries: planTypeData.countries_enabled,
      policyId: planTypeData.policy_id,
    };
  }

  private async handleEsimCreationOrUpdate(
    createEsim: boolean,
    existingEsimIccid: string | undefined,
    userId: number,
    esimDetails: { region: string; tag?: string; customer_id?: string },
  ) {
    if (createEsim) {
      return this.createEsim(esimDetails, userId);
    } else if (existingEsimIccid) {
      return this.updateEsim(existingEsimIccid, userId);
    } else {
      throw new HttpException(
        'eSIM oluşturulması veya mevcut eSIM sağlanması gerekiyor.',
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  private async createEsim(
    esimDetails: { region: string; tag?: string; customer_id?: string },
    userId: number,
  ) {
    try {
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
      return this.databaseService.client.esim.create({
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
    } catch (error) {
      if (axios.isAxiosError(error)) {
        this.logger.error(
          'Axios error in createEsim:',
          error.response?.data || error.message,
        );
        throw new HttpException(
          `eSIM oluşturulamadı: ${error.response?.data || error.message}`,
          HttpStatus.BAD_REQUEST,
        );
      } else {
        this.logger.error('Unexpected error in createEsim:', error.message);
        throw new HttpException(
          `eSIM oluşturulamadı: ${error.message}`,
          HttpStatus.BAD_REQUEST,
        );
      }
    }
  }

  private async updateEsim(existingEsimIccid: string, userId: number) {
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

      console.log(esimResponse.data);

      if (esimResponse.status !== 200) {
        throw new HttpException(
          `eSIM doğrulanamadı: ${esimResponse.data.message}`,
          HttpStatus.BAD_REQUEST,
        );
      }

      const esimData: Esim = esimResponse.data?.esim;

      if (!esimData) {
        throw new HttpException(
          'eSIM verisi alınamadı',
          HttpStatus.BAD_REQUEST,
        );
      }

      if (!esimData.customer_id) {
        throw new HttpException(
          'eSIM müşteri bilgisi bulunamadı',
          HttpStatus.BAD_REQUEST,
        );
      }

      const customer = await this.databaseService.client.customer.findFirst({
        where: { mayaId: esimData.customer_id },
      });

      console.log(customer);

      if (!customer) {
        throw new HttpException(
          `Customer kaydı bulunamadı. Müşteri ID: ${esimData.customer_id}`,
          HttpStatus.NOT_FOUND,
        );
      }

      return this.databaseService.client.esim.upsert({
        where: { iccid: existingEsimIccid },
        update: {
          status: EsimState.RELEASED,
          uid: esimData.uid,
          user: { connect: { id: userId } },
          customer: { connect: { id: customer.id } },
        },
        create: {
          customer: { connect: { id: customer.id } },
          status: EsimState.RELEASED,
          iccid: esimData.iccid,
          uid: esimData.uid,
          user: { connect: { id: userId } },
        },
      });
    } catch (error) {
      this.logger.error(error.response?.data?.message || error.message);
      throw new HttpException(
        `eSIM doğrulanamadı: ${error.response?.data?.message || error.message}`,
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  private schedulePlanActivation(
    esim: CreateEsim,
    planTypeId: string,
    userId: number,
    amount: number,
    customer_id: string | undefined,
    start_time: string,
    planTypeData: any,
  ) {
    const cronTime = new Date(start_time);
    this.schedulerService.addCronJob(
      `activate-plan-${userId}-${esim.iccid}`,
      cronTime,
      async () => {
        await this.activatePlan(esim, planTypeId, userId, amount, customer_id);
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
  }

  private async activatePlan(
    esim: CreateEsim,
    planTypeId: string,
    userId: number,
    amount: number,
    customer_id: string | undefined,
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
      console.log(planData);

      const dataQuotaBytes = BigInt(planData.plan.data_quota_bytes);
      const dataBytesRemaining = BigInt(planData.plan.data_bytes_remaining);

      const plan = await this.databaseService.client.plan.create({
        data: {
          mayaId: planData.plan.id,
          user: { connect: { id: userId } },
          esim: { connect: { id: esim.id } },
          planType: { connect: { id: planTypeId } },
          status: PlanStatus.ACTIVE,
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
        dataQuotaBytes: plan.dataQuotaBytes.toString(),
        dataBytesRemaining: plan.dataBytesRemaining.toString(),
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

  async findPlanByEsimId(esimId: number) {
    const plan = await this.databaseService.client.plan.findUnique({
      where: { esimId },
      include: {
        esim: true,
      },
    });

    return plan;
  }

  async findPlanByEsimIdAndPlanId(
    esimId: number,
    planId: string,
  ): Promise<Plan | null> {
    return this.databaseService.client.plan.findFirst({
      where: { esimId, id: planId },
    });
  }

  async findPlansByPhoneNumber(phone: string): Promise<Plan[]> {
    return this.databaseService.client.plan.findMany({
      where: { user: { phone } },
    });
  }

  async findPlansByEsimId(esimId: number): Promise<Plan[]> {
    return this.databaseService.client.plan.findMany({
      where: { esimId },
    });
  }

  async findPlanByPlanId(planId: string): Promise<Plan | null> {
    return this.databaseService.client.plan.findFirst({
      where: { id: planId },
    });
  }
  @Cron(CronExpression.EVERY_HOUR)
  async syncPlanData() {
    this.logger.log('Starting plan data sync process...');

    const plans = await this.databaseService.client.plan.findMany({
      include: {
        esim: true,
      },
    });

    console.log(plans);
    for (const plan of plans) {
      try {
        this.logger.log(
          `Syncing plan ID: ${plan.mayaId}, eSIM ICCID: ${plan.esim.iccid}`,
        );

        const response = await axios.get(
          `https://api.maya.net/connectivity/v1/esim/${plan.esim.iccid}/plan/${plan?.mayaId}`,
          {
            headers: {
              Authorization: this.configService.get<string>('MAYA_AUTH_TOKEN'),
              'Content-Type': 'application/json',
            },
          },
        );

        const planData: PlanResponse = response?.data;
        const dataQuotaBytes = BigInt(planData.plan.data_quota_bytes);
        const dataBytesRemaining = BigInt(planData.plan.data_bytes_remaining);

        await this.databaseService.client.plan.update({
          where: { id: plan.id },
          data: {
            dataQuotaBytes: dataQuotaBytes,
            dataBytesRemaining: dataBytesRemaining,
            networkStatus: planData.plan.network_status,
          },
        });

        this.logger.log(`Successfully synced plan ID: ${plan.id}`);
      } catch (error) {
        this.logger.error(
          `Failed to sync plan ID: ${plan.id}. Error: ${error.message}`,
        );
      }
    }

    this.logger.log('Completed plan data sync process.');
  }
}
