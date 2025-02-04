import {
  Controller,
  Post,
  Body,
  UseGuards,
  Req,
  Get,
  Put,
  BadRequestException,
  HttpException,
  InternalServerErrorException,
  NotFoundException,
  UnauthorizedException,
  Param,
} from '@nestjs/common';
import { PlansService } from './plans.service';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { PurchasePlanDTO } from './dto/purchase-plan.dto';
import { RenewPlanDto } from './dto/renew-plan.dto';
import { StripeService } from 'src/payment/stripe.service';
import bytes from 'bytes';
import { PlanStatus } from '@prisma/client';

export interface Request extends Express.Request {
  user: any;
}

@Controller('plans')
export class PlansController {
  constructor(
    private readonly plansService: PlansService,
    private readonly stripeService: StripeService,
  ) {}

  @Post('test-payment')
  @UseGuards(JwtAuthGuard)
  async testPayment(@Req() req: Request) {
    console.log('Test payment initiated for user:', req.user['sub']);

    const purchaseData: PurchasePlanDTO = {
      productId: 33287,
      createEsim: true,
      autoRecharge: true,
      esimDetails: {
        tag: 'test payment',
        region: 'aw',
        customer_id: 'N5ytzM0uAaq6',
      },
      paymentMethod: 'card',
    };

    try {
      const session = await this.stripeService.createPlanCheckoutSession(
        req.user['sub'],
        purchaseData.productId,
        purchaseData,
      );

      console.log('Checkout session created:', {
        sessionId: session.id,
        url: session.url,
        metadata: session.metadata,
      });

      return session;
    } catch (error) {
      console.error('Error creating checkout session:', error);
      throw error;
    }
  }

  @Post('purchase')
  @UseGuards(JwtAuthGuard)
  async purchasePlan(
    @Body() body: PurchasePlanDTO,
    @Req() req: Request,
  ): Promise<any> {
    const userId = req.user.sub;
    const {
      productId,
      createEsim,
      esimDetails,
      existingEsimIccid,
      start_time,
      autoRecharge,
    } = body;
    if (body.paymentMethod === 'card') {
      // Kredi kartı ile ödeme için checkout session
      const session = await this.stripeService.createPlanCheckoutSession(
        userId,
        body.productId,
        body,
      );
      return session;
    } else {
      // Mevcut bakiye ile ödeme işlemi
      const result = await this.plansService.purchasePlan(
        userId,
        productId,
        createEsim,
        esimDetails,
        existingEsimIccid,
        start_time,
        autoRecharge,
      );
      return result;
    }
  }

  @Get('balance')
  @UseGuards(JwtAuthGuard)
  async getAccountBalance(@Req() req: Request) {
    const userId = req.user.sub;
    const balance = await this.plansService.getAccountBalance(userId);
    return { balance };
  }

  @Put('renew')
  @UseGuards(JwtAuthGuard)
  async renewPlan(
    @Body() renewPlanDto: RenewPlanDto,
    @Req() req: Request,
  ): Promise<any> {
    const userId = req.user.sub;
    const { iccid, planId } = renewPlanDto;

    try {
      const result = await this.plansService.renewPlan(userId, iccid, planId);
      return result;
    } catch (error) {
      return { message: error.message };
    }
  }

  @Get('/:iccid')
  @UseGuards(JwtAuthGuard)
  async getPlansByEsimIccid(
    @Param('iccid') iccid: string,
    @Req() req: Request,
  ) {
    try {
      const esim = await this.plansService.findEsimByIccid(iccid);
      if (!esim) {
        throw new NotFoundException('eSIM not found');
      }
      if (esim.userId !== req.user['sub']) {
        throw new UnauthorizedException(
          'You do not have permission to view these plans',
        );
      }

      const plans = await this.plansService.getPlansByEsimId(esim.id);

      return {
        esim: {
          iccid: esim.iccid,
          status: esim.status,
          networkStatus: esim.networkStatus,
          serviceStatus: esim.serviceStatus,
          activationCode: esim.activationCode,
          region: esim.region,
        },
        plans: await Promise.all(
          plans.map(async (plan) => {
            const remainingDays = plan.endTime
              ? Math.max(
                  0,
                  Math.ceil(
                    (new Date(plan.endTime).getTime() - new Date().getTime()) /
                      (1000 * 60 * 60 * 24),
                  ),
                )
              : plan.planType?.validityDays;

       
            const dataQuotaBytes = BigInt(
              plan.planType.dataQuotaMb * 1024 * 1024,
            );
            const dataQuotaGb = Number(dataQuotaBytes) / (1024 * 1024 * 1024);

            return {
              id: plan.id,
              status: plan.status,
              statusDetails: this.getPlanStatusDetails(
                plan.status,
                plan.networkStatus,
              ),
              startTime: plan.startTime,
              endTime: plan.endTime,
              planTypeName: plan.planType?.name,
              validity: {
                total: plan.planType?.validityDays,
                remaining: remainingDays,
                formatted: `${remainingDays} days`,
              },
              dataQuota: {
                bytes: dataQuotaBytes.toString(),
                formatted: `${dataQuotaGb.toFixed(5)} GB`,
              },
              dataRemaining: {
                bytes: dataQuotaBytes.toString(),
                formatted: `${dataQuotaGb.toFixed(5)} GB`,
              },
              dataUsage: {
                percent: plan.dataBytesUsedPercent ?? 0,
                formatted: `${plan.dataBytesUsedPercent ?? 0}%`,
              },
              networkStatus: plan.networkStatus,
              autoRecharge: plan.autoRecharge,
              price: {
                amount: plan.price,
                currency: 'USD',
                formatted: `$${plan.price?.toFixed(2)}`,
              },
              countriesEnabled: plan.countriesEnabled,
              createdAt: plan.createdAt,
              updatedAt: plan.updatedAt,
            };
          }),
        ),
      };
    } catch (error) {
      if (
        error instanceof NotFoundException ||
        error instanceof UnauthorizedException
      ) {
        throw error;
      }
      throw new InternalServerErrorException(
        'An error occurred while fetching the plans',
      );
    }
  }

  private getPlanStatusDetails(
    status: PlanStatus,
    networkStatus: string | null,
  ): string {
    if (status === 'SCHEDULED') return 'Scheduled for activation';
    if (status === 'ACTIVE' && networkStatus === 'NOT_ACTIVE')
      return 'Waiting for activation';
    if (status === 'ACTIVE' && networkStatus === 'ACTIVE')
      return 'Active and running';
    if (status === 'EXPIRED') return 'Plan expired';
    if (status === 'INACTIVE') return 'Plan inactive';
    return 'Unknown status';
  }
}
