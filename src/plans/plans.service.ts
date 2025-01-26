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
import {
  EsimState,
  OrderStatus,
  Plan,
  PlanStatus,
  ProductTemplate,
} from '@prisma/client';
import { Esim, EsimResponse } from './interfaces/esim-response.interface';
import { PlanResponse } from './interfaces/plan-response.interface';
import { Cron, CronExpression } from '@nestjs/schedule';
import {
  NotificationPayloadDto,
  NotificationType,
} from 'src/notification/dto/notification-payload.dto';
import { NotificationService } from 'src/notification/notification.service';
import { QRCodeService } from 'src/qrcode/qrcode.service';
import { S3Service } from 'src/s3/s3.service';
import { InvoiceService } from 'src/invoice/invoice.service';
import { CreateInvoiceDto } from 'src/invoice/dto/create-invoice.dto';
import { mapRegion } from 'utils/region-mapper';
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
    private readonly notificationService: NotificationService,
    private readonly qrcodeService: QRCodeService,
    private readonly s3Service: S3Service,
    private readonly invoiceService: InvoiceService,
  ) {}

  private async generateAndSendInvoice(
    order: any,
    user: any,
    productTemplate: any,
  ) {
    try {
      const invoiceItems = [
        {
          description: productTemplate.templateName,
          startDate: new Date().toISOString(),
          quantity: 1,
          rate: productTemplate.price,
          total: productTemplate.price,
        },
      ];

      const createInvoiceDto: CreateInvoiceDto = {
        userId: user.id,
        invoiceDate: new Date().toISOString(),
        dueDate: new Date(
          new Date().setDate(new Date().getDate() + 7),
        ).toISOString(),
        totalAmount: productTemplate.price,
        currency: 'USD',
        customerInfo: {
          name: user.name,
          address: 'User Address',
          taxId: 'Tax ID',
        },
        items: invoiceItems,
      };

      const [invoice, invoiceUrl] = await Promise.all([
        this.invoiceService.createInvoice(createInvoiceDto, order.id),
        this.invoiceService.generateInvoice(createInvoiceDto),
      ]);

      return { invoice, invoiceUrl };
    } catch (error) {
      this.logger.error('Invoice generation failed:', error);
      throw error;
    }
  }

  private async sendConfirmationEmailAsync(
    userId: number,
    qrCodeDataURL: string,
    smdpAddress?: string,
    apn?: string,
    planStartDate?: string,
    userName?: string,
    planName?: string,
    activationCode?: string,
  ) {
    try {
      const user = await this.databaseService.prisma.user.findUnique({
        where: { id: userId },
        select: { email: true },
      });

      if (!user?.email) {
        throw new Error('User email not found');
      }

      const s3QrCodeUrl = await this.uploadQRCodeToS3(
        qrCodeDataURL,
        `qrcodes/${userId}/qrcode.png`,
      );

      return this.notificationService.sendNotification({
        recipient: user.email,
        message: 'Plan purchase completed. Please scan the QR code.',
        subject: 'Plan Purchase Confirmation and QR Code',
        type: NotificationType.EMAIL,
        context: {
          qrCode: s3QrCodeUrl,
          activationCode,
          smdpAddress,
          apn,
          planStartDate,
          userName,
          planName,
        },
        template: 'plan-purchase-confirmation',
      });
    } catch (error) {
      this.logger.error('Email confirmation failed:', error);
      throw error;
    }
  }

  private async uploadQRCodeToS3(
    qrCodeDataURL: string,
    key: string,
  ): Promise<string> {
    const base64Data = qrCodeDataURL.replace(/^data:image\/png;base64,/, '');
    const buffer = Buffer.from(base64Data, 'base64');

    const uploadUrl = await this.s3Service.getPresignedUploadUrl(
      key,
      'image/png',
    );
    await axios.put(uploadUrl, buffer, {
      headers: {
        'Content-Type': 'image/png',
      },
    });

    const cloudFrontUrl = this.getCloudFrontUrl(key);
    return cloudFrontUrl;
  }

  private getCloudFrontUrl(key: string): string {
    const cloudFrontDomain =
      this.configService.get<string>('CLOUDFRONT_DOMAIN');
    return `${cloudFrontDomain}/${key}`;
  }

  async purchasePlan(
    userId: number,
    productId: number,
    createEsim: boolean,
    esimDetails: { region: string; tag?: string; customer_id?: string },
    existingEsimIccid?: string,
    start_time?: string,
    autoRecharge: boolean = false,
    paymentMethod: 'card' | 'balance' = 'balance',
  ) {
    return await this.databaseService.prisma.$transaction(
      async (prisma) => {
        const productTemplateWithPlanType =
          await this.getProductWithPlanType(productId);
        const productTemplate = productTemplateWithPlanType;
        const planTypeData = productTemplateWithPlanType.planType;

        let [currentUser] = await Promise.all([
          prisma.user.findUnique({
            where: { id: userId },
            include: { balance: true },
          }),

          esimDetails.customer_id
            ? this.validateCustomer(esimDetails.customer_id)
            : Promise.resolve(),
        ]);

        if (paymentMethod === 'balance') {
          if (
            !currentUser?.balance ||
            currentUser.balance.balance < productTemplate.price
          ) {
            throw new BadRequestException(
              `Insufficient balance. Please top up your account.`,
            );
          }

          await prisma.user.update({
            where: { id: userId },
            data: {
              balance: {
                update: {
                  balance: {
                    decrement: productTemplate.price,
                  },
                },
              },
            },
          });

          currentUser = await prisma.user.findUnique({
            where: { id: userId },
            include: { balance: true },
          });
        }

        const order = await prisma.order.create({
          data: {
            userId: userId,
            productId: productTemplate.id,
            amount: productTemplate.price,
            currency: 'USD',
            status: OrderStatus.PENDING,
          },
        });

        try {
          const esim = await this.handleEsimCreationOrUpdate(
            createEsim,
            existingEsimIccid,
            userId,
            esimDetails,
          );

          let planResult;
          if (start_time) {
            planResult = this.schedulePlanActivation(
              prisma,
              esim,
              productTemplate.planTypeId,
              userId,
              productTemplate.price,
              esimDetails.customer_id,
              start_time,
              planTypeData,
              autoRecharge,
            );
          } else {
            planResult = await this.activatePlan(
              prisma,
              esim,
              planTypeData.uid,
              productTemplate.planTypeId,
              userId,
              productTemplate.price,
              esimDetails.customer_id,
              autoRecharge,
            );
          }

          await prisma.order.update({
            where: { id: order.id },
            data: { status: OrderStatus.COMPLETED },
          });

          const qrCodeDataURL = await this.qrcodeService.generateQRCode(
            esim?.activationCode,
          );

          Promise.all([
            this.generateAndSendInvoice(order, currentUser, productTemplate),
            this.sendConfirmationEmailAsync(
              userId,
              qrCodeDataURL,
              esim?.smdpAddress,
              esim?.apn,
              planResult?.startTime,
              currentUser?.name,
              productTemplate.templateName,
              esim?.activationCode,
            ),
          ]).catch((error) => {
            this.logger.error('Background tasks failed:', error);
          });

          return {
            order,
            plan: {
              ...planResult,
              dataQuotaBytes: planResult.dataQuotaBytes.toString(),
              dataBytesRemaining: planResult.dataBytesRemaining.toString(),
            },
            user: currentUser,
            message: 'Plan successfully purchased and eSIM created.',
          };
        } catch (error) {
          await prisma.order.update({
            where: { id: order.id },
            data: { status: OrderStatus.FAILED },
          });

          this.logger.error(
            `Plan purchase failed for Order ID: ${order.id}, User ID: ${userId}. Error: ${error.message}`,
            error.stack,
          );

          if (
            error instanceof BadRequestException ||
            error instanceof NotFoundException
          ) {
            throw error;
          }

          throw new InternalServerErrorException(
            'An error occurred during plan purchase.',
          );
        }
      },
      {
        timeout: 30000,
        maxWait: 5000,
      },
    );
  }

  private async sendConfirmationEmail(
    userId: number,
    qrCodeDataURL: string,
    smdpAddress?: string,
    apn?: string,
    planStartDate?: string,
    userName?: string,
    planName?: string,
    activationCode?: string,
  ) {
    const user = await this.databaseService.prisma.user.findUnique({
      where: { id: userId },
      select: { email: true },
    });

    if (!user || !user.email) {
      this.logger.error(
        `Kullanıcı veya email adresi bulunamadı. Kullanıcı ID: ${userId}`,
      );
      throw new Error('Kullanıcı email bilgisi bulunamadı.');
    }

    const s3QrCodeUrl = await this.uploadQRCodeToS3(
      qrCodeDataURL,
      `qrcodes/${userId}/qrcode.png`,
    );

    await this.notificationService.sendNotification({
      recipient: user.email,
      message: 'Plan satın alma işleminiz tamamlandı. QR kodunu okutunuz.',
      subject: 'Plan Satın Alma Onayı ve QR Kodu',
      type: NotificationType.EMAIL,
      context: {
        qrCode: s3QrCodeUrl,
        activationCode,
        smdpAddress,
        apn,
        planStartDate,
        userName,
        planName,
      },
      template: 'plan-purchase-confirmation',
    });
  }

  private async getProductWithPlanType(productId: number): Promise<any> {
    try {
      const productTemplateWithPlanType =
        await this.databaseService.prisma.productTemplate.findUnique({
          where: { id: productId },
          include: { planType: true },
        });

      if (!productTemplateWithPlanType) {
        throw new NotFoundException('Product not found');
      }

      const mayaPlanType = productTemplateWithPlanType.planType.uid;
      const planTypeData = await this.fetchPlanType(mayaPlanType);

      await this.databaseService.prisma.planType.upsert({
        where: { id: productTemplateWithPlanType.planTypeId },
        update: this.mapPlanTypeData(planTypeData),
        create: {
          id: productTemplateWithPlanType.planTypeId,
          ...this.mapPlanTypeData(planTypeData),
        },
      });

      return productTemplateWithPlanType;
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }

      this.logger.error(
        `Product ID ${productId} retrieval failed: ${error.message}`,
        error.stack,
      );
      throw new InternalServerErrorException(
        'An unexpected error occurred while retrieving the product.',
      );
    }
  }

  private async validateInput(
    userId: number,
    productPrice: number,
    createEsim: boolean,
    existingEsimIccid?: string,
    esimDetails?: { customer_id?: string },
  ): Promise<void> {
    try {
      if (createEsim && existingEsimIccid) {
        throw new BadRequestException(
          'Hem existingEsimIccid hem de createEsim parametreleri aynı anda sağlanamaz.',
        );
      }

      if (esimDetails?.customer_id) {
        await this.validateCustomer(esimDetails.customer_id);
      }

      const user = await this.databaseService.prisma.user.findUnique({
        where: { id: userId },
        include: { balance: true },
      });

      if (!user) {
        throw new NotFoundException(
          `Kullanıcı bulunamadı. Kullanıcı ID: ${userId}`,
        );
      }

      if (!user.balance) {
        throw new BadRequestException(
          'Kullanıcının bakiye bilgisi bulunamadı.',
        );
      }

      const userBalance = user?.balance?.balance;
      if (userBalance < productPrice) {
        throw new BadRequestException(
          `Yetersiz bakiye. Bu ürünü satın almak için en az ${productPrice} birim bakiyeye ihtiyacınız var.`,
        );
      }
    } catch (error) {
      if (
        error instanceof BadRequestException ||
        error instanceof NotFoundException ||
        error instanceof HttpException
      ) {
        throw error;
      }

      this.logger.error(
        `Girdi doğrulaması başarısız oldu. Kullanıcı ID: ${userId}, Hata: ${error.message}`,
        error.stack,
      );
      throw new InternalServerErrorException(
        'Girdi doğrulaması sırasında beklenmeyen bir hata oluştu.',
      );
    }
  }

  private async fetchPlanType(planTypeId: string): Promise<any> {
    try {
      console.log('planTypeIddd: ', planTypeId);
      const response = await axios.get(
        `https://api.maya.net/connectivity/v1/plan-type/${planTypeId}`,
        {
          headers: {
            Authorization: this.configService.get<string>('MAYA_AUTH_TOKEN'),
            'Content-Type': 'application/json',
          },
        },
      );

      if (response.status !== 200) {
        throw new HttpException(
          `Plan Type validation failed: ${response.data.message}`,
          HttpStatus.BAD_REQUEST,
        );
      }

      return response.data.plan_type;
    } catch (error) {
      this.logger.error(
        `Failed to fetch PlanType ID ${planTypeId}: ${error.message}`,
        error.stack,
      );
      if (error.response && error.response.status === 404) {
        throw new NotFoundException('Plan Type not found');
      }
      throw new InternalServerErrorException(
        'An error occurred while fetching the plan type.',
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
      policyName: planTypeData.policy_name,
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
      let mappedRegion;
      try {
        mappedRegion = mapRegion(esimDetails.region);
      } catch (error) {
        this.logger.error(`Region mapping failed: ${error.message}`);
        throw new BadRequestException(`Invalid region: ${esimDetails.region}`);
      }

      const esimResponse = await axios.post(
        'https://api.maya.net/connectivity/v1/esim',
        {
          region: mappedRegion,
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

      return this.databaseService.prisma.esim.create({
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
          region: esimDetails.region,
        },
      });
    } catch (error) {
      if (axios.isAxiosError(error)) {
        this.logger.error('Axios error in createEsim:', error.response?.data);
        throw new HttpException(
          `eSIM oluşturulamadı: ${JSON.stringify(error.response?.data)}`,
          HttpStatus.BAD_REQUEST,
        );
      }
      throw error;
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

      const customer = await this.databaseService.prisma.customer.findFirst({
        where: { mayaId: esimData.customer_id },
      });

      console.log(customer);

      if (!customer) {
        throw new HttpException(
          `Customer kaydı bulunamadı. Müşteri ID: ${esimData.customer_id}`,
          HttpStatus.NOT_FOUND,
        );
      }

      return this.databaseService.prisma.esim.upsert({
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
    prisma: any,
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
          prisma,
          esim,
          planTypeId,
          planTypeData.uid,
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
    prisma: any,
    esim: CreateEsim,
    planTypeId: string,
    dbPlanTypeId: string,
    userId: number,
    amount: number,
    customer_id: string | undefined,
    autoRecharge: boolean = false,
  ) {
    try {
      console.log(esim);
      console.log(planTypeId);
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
        throw new BadRequestException(
          `Plan eklenemedi: ${planResponse.data.message}`,
        );
      }

      const planData: PlanResponse = planResponse.data;

      const dataQuotaBytes = BigInt(planData.plan.data_quota_bytes);
      const dataBytesRemaining = BigInt(planData.plan.data_bytes_remaining);

      const planTypeData =
        await this.databaseService.prisma.planType.findUnique({
          where: { id: planTypeId },
        });

      let endTime: Date | null = null;
      if (planTypeData && planTypeData.validityDays) {
        endTime = new Date();
        endTime.setDate(endTime.getDate() + planTypeData.validityDays);
      } else {
        this.logger.warn('Plan type validity_days bulunamadı.');
      }

      const plan = await prisma.plan.create({
        data: {
          mayaId: planData.plan.id,
          user: { connect: { id: userId } },
          esim: { connect: { id: esim.id } },
          planType: { connect: { id: dbPlanTypeId } },
          status: PlanStatus.ACTIVE,
          customer: { connect: { mayaId: customer_id } },
          startTime: new Date(planData.plan.start_time),
          endTime: endTime,
          networkStatus: planData.plan.network_status,
          dataQuotaBytes: dataQuotaBytes,
          dataBytesRemaining: dataBytesRemaining,
          countriesEnabled: planData.plan.countries_enabled,
          autoRecharge: autoRecharge,
          price: amount,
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

      return plan;
    } catch (error) {
      this.logger.error(
        `Plan activation failed: ${error.message}`,
        error.stack,
      );

      if (error.response && error.response.status === 400) {
        throw new BadRequestException(
          error.response.data.message ||
            'Invalid data provided for plan activation.',
        );
      }

      throw new InternalServerErrorException(
        error.message || 'An error occurred while activating the plan.',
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
    const user = await this.databaseService.prisma.user.findUnique({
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
    const plan = await this.databaseService.prisma.plan.findUnique({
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
    return this.databaseService.prisma.plan.findFirst({
      where: { esimId, id: planId },
    });
  }

  async findPlansByPhoneNumber(phone: string): Promise<Plan[]> {
    return this.databaseService.prisma.plan.findMany({
      where: { user: { phone } },
    });
  }

  async findPlansByEsimId(esimId: number): Promise<Plan[]> {
    return this.databaseService.prisma.plan.findMany({
      where: { esimId },
    });
  }

  async findPlanByPlanId(planId: string): Promise<Plan | null> {
    return this.databaseService.prisma.plan.findFirst({
      where: { id: planId },
    });
  }
  @Cron(CronExpression.EVERY_HOUR)
  async syncPlanData() {
    this.logger.log('Starting plan data sync process...');

    const plans = await this.databaseService.prisma.plan.findMany({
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

        await this.databaseService.prisma.plan.update({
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

    const esims = await this.databaseService.prisma.esim.findMany();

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

        await this.databaseService.prisma.esim.update({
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

  async renewPlan(userId: number, iccid: string, planId: string): Promise<any> {
    try {
      const esim = await this.databaseService.prisma.esim.findFirst({
        where: {
          iccid: iccid,
          userId: userId,
        },
      });

      if (!esim) {
        throw new NotFoundException('eSIM not found');
      }

      const plan = await this.databaseService.prisma.plan.findFirst({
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

      const updatedPlan = await this.databaseService.prisma.plan.update({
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

  async findEsimByIccid(iccid: string) {
    return this.databaseService.prisma.esim.findUnique({
      where: { iccid },
    });
  }

  async getPlansByEsimId(esimId: number) {
    return this.databaseService.prisma.plan.findMany({
      where: { esimId },
      include: {
        planType: true,
      },
      orderBy: {
        createdAt: 'desc',
      },
    });
  }

  async getPlanType(planTypeId: string) {
    return this.databaseService.prisma.planType.findUnique({
      where: { id: planTypeId },
    });
  }
}
