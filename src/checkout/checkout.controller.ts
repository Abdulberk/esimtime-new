// src/checkout/checkout.controller.ts
import {
  Controller,
  Post,
  Get,
  UseGuards,
  Headers,
  Query,
  BadRequestException,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { CheckoutService } from './checkout.service';
import { Throttle } from '@nestjs/throttler';

@Controller('checkout')
export class CheckoutController {
  constructor(private readonly checkoutService: CheckoutService) {}

  @UseGuards(JwtAuthGuard)
  @Throttle({ default: { limit: 3, ttl: 60000 } })
  @Post()
  async checkout(
    @CurrentUser() userId: number,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    if (idempotencyKey) {
      const existingSession =
        await this.checkoutService.getSessionByIdempotencyKey(idempotencyKey);
      if (existingSession) {
        return this.checkoutService.getCheckoutResult(existingSession.id);
      }
    }

    const session = await this.checkoutService.createSession(
      userId,
      idempotencyKey,
    );

    return this.checkoutService.processCheckout(userId, session.id);
  }

  @Get('verify')
  async verifyCheckout(
    @Query('orderId') orderId: string,
    @Headers('x-success-token') successToken: string,
  ) {
    if (!orderId || !successToken) {
      throw new BadRequestException('Missing required parameters');
    }

    const isValid = await this.checkoutService.verifySuccessToken(
      parseInt(orderId),
      successToken,
    );

    return { valid: isValid };
  }
}
