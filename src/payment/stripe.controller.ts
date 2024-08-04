import { Controller, Post, Body, Get, Query, Render } from '@nestjs/common';
import { StripeService } from './stripe.service';
@Controller('payment')
export class StripeController {
  constructor(private readonly stripeService: StripeService) {}

  @Post('create-checkout-session')
  async createCheckoutSession(
    @Body('amount') amount: number,
    @Body('userId') userId: number,
  ) {
    console.log(amount, userId);
    const session = await this.stripeService.createCheckoutSession(
      userId,
      amount,
    );
    return session;
  }

  @Get('success')
  @Render('success')
  async paymentSuccess(
    @Query('session_id') sessionId: string,
    @Query('user_id') userId: string,
    @Query('amount') amount: string,
  ) {
    return { sessionId, userId, amount };
  }

  @Get('failure')
  @Render('failed')
  async paymentFailed() {
    return {};
  }
}
