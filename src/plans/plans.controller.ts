import { Controller, Post, Body, UseGuards, Req, Get } from '@nestjs/common';
import { PlansService } from './plans.service';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { PurchasePlanDTO } from './dto/purchase-plan.dto';

interface Request extends Express.Request {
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
      planTypeId,
      amount,
      createEsim,
      esimDetails,
      existingEsimIccid,
      start_time,

    } = body;

    const userId = req.user.sub;
    try {
      const result = await this.plansService.purchasePlan(
        userId,
        planTypeId,
        amount,
        createEsim,
        esimDetails,
        existingEsimIccid,
        start_time,
      );
      return result;
    } catch (error) {
      return { message: error.message };
    }
  }

  @Get('balance')
  @UseGuards(JwtAuthGuard)
  async getAccountBalance(@Req() req: Request) {
    const userId = req.user.sub;
    const balance = await this.plansService.getAccountBalance(userId);
    return { balance };
  }
}
