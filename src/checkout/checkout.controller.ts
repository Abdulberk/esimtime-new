// src/checkout/checkout.controller.ts
import {
  Controller,
  Post,
  Get,
  UseGuards,
  Headers,
  Query,
  BadRequestException,
  Body,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { CheckoutService } from './checkout.service';
import { Throttle } from '@nestjs/throttler';
import { StripeService } from 'src/payment/stripe.service';
import { CartService } from 'src/cart/cart.service';
import { PaymentMethod } from 'src/order/dto/create-bulk-order.dto';

@Controller('checkout')
export class CheckoutController {
  constructor(
    private readonly checkoutService: CheckoutService,
    private readonly stripeService: StripeService,
    private readonly cartService: CartService,
  ) {}

  @UseGuards(JwtAuthGuard)
  @Throttle({ default: { limit: 3, ttl: 60000 } })
  @Post()
  async checkout(
    @CurrentUser() userId: number,
    @Headers('idempotency-key') idempotencyKey?: string,
    @Body('paymentMethod') paymentMethod: PaymentMethod = PaymentMethod.BALANCE,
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

    if (paymentMethod === PaymentMethod.CARD) {
      const cart = await this.cartService.getCart(userId);
      const stripeSession = await this.stripeService.createBulkCheckoutSession(
        userId,
        cart.items,
        session.id,
      );
      return {
        success: true,
        checkoutUrl: stripeSession.url,
        sessionId: stripeSession.id,
      };
    }

    return this.checkoutService.processCheckout(
      userId,
      session.id,
      paymentMethod,
    );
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
