import {
  Injectable,
  HttpException,
  HttpStatus,
  Logger,
  NotFoundException,
  BadRequestException,
  InternalServerErrorException,
} from '@nestjs/common';
import { DatabaseService } from 'src/database/database.service';
import axios from 'axios';
import { ConfigService } from '@nestjs/config';
import { SchedulerService } from 'src/scheduler/scheduler.service';
import { EsimState, Plan, PlanStatus } from '@prisma/client';
import { Esim, EsimResponse } from './interfaces/esim-response.interface';
import { PlanResponse } from './interfaces/plan-response.interface';
import { Cron, CronExpression } from '@nestjs/schedule';
import { NotificationPayloadDto } from 'src/notification/dto/notification-payload.dto';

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
    autoRecharge: boolean = false,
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
        autoRecharge,
      );
    } else {
      return this.activatePlan(
        esim,
        planTypeId,
        userId,
        amount,
        esimDetails.customer_id,
        autoRecharge,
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
    autoRecharge: boolean,
  ) {
    const cronTime = new Date(start_time);
    this.schedulerService.addCronJob(
      `activate-plan-${userId}-${esim.iccid}`,
      cronTime,
      async () => {
        const result = await this.activatePlan(
          esim,
          planTypeId,
          userId,
          amount,
          customer_id,
        );

        const { endTime } = result;

        const endTimeString = endTime ? new Date(endTime).toISOString() : null;

        if (autoRecharge) {
          this.schedulePlanRenewal(
            userId,
            esim.iccid,
            result.planId,
            endTimeString,
          );
        }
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
        autoRecharge,
      },
    };
  }

  private async activatePlan(
    esim: CreateEsim,
    planTypeId: string,
    userId: number,
    amount: number,
    customer_id: string | undefined,
    autoRecharge: boolean = false,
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

      const planTypeData =
        await this.databaseService.client.planType.findUnique({
          where: { id: planTypeId },
        });

      let endTime: Date | null = null;
      if (planTypeData && planTypeData.validityDays) {
        endTime = new Date();
        endTime.setDate(endTime.getDate() + planTypeData.validityDays);
      } else {
        this.logger.warn('Plan type validity_days bulunamadı.');
      }

      const plan = await this.databaseService.client.plan.create({
        data: {
          mayaId: planData.plan.id,
          user: { connect: { id: userId } },
          esim: { connect: { id: esim.id } },
          planType: { connect: { id: planTypeId } },
          status: PlanStatus.ACTIVE,
          customer: { connect: { mayaId: customer_id } },
          startTime: new Date(planData.plan.start_time),
          endTime: endTime,
          networkStatus: planData.plan.network_status,
          dataQuotaBytes: dataQuotaBytes,
          dataBytesRemaining: dataBytesRemaining,
          countriesEnabled: planData.plan.countries_enabled,
          autoRecharge: autoRecharge,
        },
      });

      if (autoRecharge && endTime) {
        this.schedulePlanRenewal(
          userId,
          esim.iccid,
          plan.id,
          endTime.toISOString(),
        );
      }

      const updatedUser = await this.databaseService.client.user.update({
        where: { id: userId },
        data: { balance: { update: { balance: { decrement: amount } } } },
        include: { balance: true },
      });

      if (autoRecharge) {
        const endTimeString = plan.endTime?.toISOString();
        if (endTimeString) {
          this.schedulePlanRenewal(userId, esim.iccid, plan.id, endTimeString);
        } else {
          this.logger.error('End time for plan is not defined or invalid');
        }
      }

      return {
        planId: plan.id,
        userId: plan.userId,
        esimId: plan.esimId,
        planTypeId: plan.planTypeId,
        status: plan.status,
        balance: updatedUser.balance?.balance,
        startTime: plan.startTime,
        endTime: plan.endTime,
        networkStatus: plan.networkStatus,
        dataQuotaBytes: plan.dataQuotaBytes.toString(),
        dataBytesRemaining: plan.dataBytesRemaining.toString(),
        countriesEnabled: plan.countriesEnabled,
        message: 'Plan successfully purchased and eSIM created.',
      };
    } catch (error) {
      throw new HttpException(error.message, HttpStatus.BAD_REQUEST);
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

        const dataBytesUsedPercentage = this.calculateRemainingQuotaPercentage(
          dataQuotaBytes,
          dataBytesRemaining,
        );

        const startTime = planData.plan.start_time
          ? new Date(planData.plan.start_time)
          : null;
        const endTime =
          planData.plan.end_time &&
          planData.plan.end_time !== '0000-00-00 00:00:00'
            ? new Date(planData.plan.end_time)
            : null;

        if (startTime && isNaN(startTime.getTime())) {
          this.logger.error(
            `Invalid startTime provided for plan ID: ${plan.id}`,
          );
          continue;
        }
        if (endTime && isNaN(endTime.getTime())) {
          this.logger.error(`Invalid endTime provided for plan ID: ${plan.id}`);
          continue;
        }

        await this.databaseService.client.plan.update({
          where: { id: plan.id },
          data: {
            dataQuotaBytes: dataQuotaBytes,
            dataBytesRemaining: dataBytesRemaining,
            dataBytesUsedPercent: dataBytesUsedPercentage,

            networkStatus: planData.plan.network_status,
            startTime: startTime,
            endTime: endTime,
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

  
  private calculateRemainingQuotaPercentage(
    dataQuotaBytes: bigint,
    dataBytesRemaining: bigint,
  ): number {
    if (dataQuotaBytes === BigInt(0)) return 0;
    const usedPercentage =
      ((Number(dataQuotaBytes) - Number(dataBytesRemaining)) /
        Number(dataQuotaBytes)) *
      100;
    return Math.round(usedPercentage * 100) / 100;
  }


  @Cron(CronExpression.EVERY_HOUR)
  async syncEsimData() {
    this.logger.log('Starting eSIM data sync process...');

    const esims = await this.databaseService.client.esim.findMany();

    for (const esim of esims) {
      try {
        this.logger.log(`Syncing eSIM ICCID: ${esim.iccid}`);

        const response = await axios.get(
          `https://api.maya.net/connectivity/v1/esim/${esim.iccid}`,
          {
            headers: {
              Authorization: this.configService.get<string>('MAYA_AUTH_TOKEN'),
              'Content-Type': 'application/json',
            },
          },
        );

        const esimData: EsimResponse = response?.data;

        await this.databaseService.client.esim.update({
          where: { id: esim.id },
          data: {
            status: esimData?.esim?.state,
            serviceStatus: esimData?.esim?.service_status,
            networkStatus: esimData?.esim?.network_status,
            activationCode: esimData?.esim?.activation_code,
            apn: esimData?.esim?.apn,
            manualCode: esimData?.esim?.manual_code,
            autoApn: esimData?.esim?.auto_apn,
            smdpAddress: esimData?.esim?.smdp_address,
            dateAssigned: esimData?.esim?.date_assigned,
            region: esimData?.esim_region,
          },
        });

        this.logger.log(`Successfully synced eSIM ICCID: ${esim.iccid}`);
      } catch (error) {
        this.logger.error(
          `Failed to sync eSIM ICCID: ${esim.iccid}. Error: ${error.message}`,
        );
      }
    }

    this.logger.log('Completed eSIM data sync process.');
  }

  private schedulePlanRenewal(
    userId: number,
    iccid: string,
    planId: string,
    endTime: string,
  ) {
    const jobName = `renew-plan-${userId}-${iccid}`;
    const existingJob = this.schedulerService.getCronJob(jobName);

    if (existingJob) {
      this.logger.warn(
        `Cron job ${jobName} zaten var, yeni job oluşturulmayacak.`,
      );
      return;
    }

    const renewalDate = new Date(endTime);

    this.schedulerService.addCronJob(jobName, renewalDate, async () => {
      this.logger.log(`Auto-renewing plan ID: ${planId} for user: ${userId}`);
      await this.renewPlan(userId, iccid, planId);
    });

    this.logger.log(
      `Scheduled auto-renewal for plan ID: ${planId} at ${renewalDate.toISOString()}`,
    );
  }

  /*   private async sendPlanUsageNotification(plan: Plan) {

    const userSettings = await this.databaseService.client.communicationSettings.findUnique({
      where: { userId: plan.userId },
    });

    if (!userSettings) {
      this.logger.warn(`No communication settings found for user ${plan.userId}`);
      return;
    }


    if (userSettings.notifyOn70Percent && plan.dataBytesUsedPercent <= 70) {
      await this.sendNotification(plan, userSettings, '70%');
    }
    if (userSettings.notifyOn50Percent && plan.dataBytesUsedPercent <= 50) {
      await this.sendNotification(plan, userSettings, '50%');
    }
    if (userSettings.notifyOn25Percent && plan.dataBytesUsedPercent <= 25) {
      await this.sendNotification(plan, userSettings, '25%');
    }
  } */

  /*  private async sendNotification(plan: Plan, settings: any, percentage: string) {
    const notificationPayload:NotificationPayloadDto = {
      to: '',
      type: 
      subject: `Plan kullanım bildirimi: ${percentage} kaldı`,
      message: `Planınızın ${percentage} kullanım kotası kaldı.`,
    };

  
    if (settings.notifyViaEmail) {
      notificationPayload.type = 'EMAIL';
      notificationPayload.to = plan.user.email;
      await this.notificationService.sendNotification(notificationPayload);
    }
    if (settings.notifyViaSms) {
      notificationPayload.type = 'SMS';
      notificationPayload.to = plan.user.phone; 
      await this.notificationService.sendNotification(notificationPayload);
    }
  } */
  async renewPlan(userId: number, iccid: string, planId: string): Promise<any> {
    try {
      const esim = await this.databaseService.client.esim.findFirst({
        where: {
          iccid: iccid,
          userId: userId,
        },
      });

      if (!esim) {
        throw new NotFoundException('eSIM not found');
      }

      const plan = await this.databaseService.client.plan.findFirst({
        where: {
          id: planId,
          userId: userId,
        },
        select: {
          mayaId: true,
          autoRecharge: true,
        },
      });

      if (!plan || !plan.mayaId) {
        throw new NotFoundException('Plan not found');
      }

      const response = await axios.put(
        `https://api.maya.net/connectivity/v1/esim/${iccid}/plan/${plan.mayaId}`,
        {},
        {
          headers: {
            Authorization: this.configService.get<string>('MAYA_AUTH_TOKEN'),
            'Content-Type': 'application/json',
          },
        },
      );

      if (response.status !== 201) {
        throw new InternalServerErrorException(
          `Plan renewal failed: ${response.data.message}`,
        );
      }

      const renewedPlanData = response.data;
      console.log(renewedPlanData);

      const updatedPlan = await this.databaseService.client.plan.update({
        where: { id: planId },
        data: {
          dataQuotaBytes: BigInt(renewedPlanData.plan?.data_quota_bytes),
          dataBytesRemaining: BigInt(
            renewedPlanData.plan?.data_bytes_remaining,
          ),
          startTime: new Date(renewedPlanData.plan.start_time),
          endTime: renewedPlanData.plan?.end_time,
          networkStatus: renewedPlanData.plan?.network_status,
        },
      });

      if (plan.autoRecharge) {
        const cronJobName = `renew-plan-${userId}-${iccid}`;
        const existingJob = this.schedulerService.getCronJob(cronJobName);

        if (!existingJob) {
          this.schedulePlanRenewal(
            userId,
            iccid,
            planId,
            renewedPlanData.plan?.end_time,
          );
        } else {
          this.logger.warn(
            `Cron job ${cronJobName} already exists, will not be added again.`,
          );
        }
      }

      return {
        message: 'Plan renewed successfully',
        plan: updatedPlan,
      };
    } catch (error) {}
  }
}
