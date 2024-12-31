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
} from '@nestjs/common';
import { PlansService } from './plans.service';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { PurchasePlanDTO } from './dto/purchase-plan.dto';
import { RenewPlanDto } from './dto/renew-plan.dto';

export interface Request extends Express.Request {
  user: any;
}

@Controller('plans')
export class PlansController {
  constructor(private readonly plansService: PlansService) {}

  @Post('purchase')
  @UseGuards(JwtAuthGuard)
  async purchasePlan(
    @Body() body: PurchasePlanDTO,
    @Req() req: Request,
  ): Promise<any> {
    const {
      productId,
      createEsim,
      esimDetails,
      existingEsimIccid,
      start_time,
      autoRecharge,
    } = body;

    const userId = req.user.sub;
    try {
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
    } catch (error) {
    
      if (
        error instanceof BadRequestException ||
        error instanceof NotFoundException ||
        error instanceof HttpException
      ) {
        throw error;
      }

      throw new InternalServerErrorException(error.message);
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
}
