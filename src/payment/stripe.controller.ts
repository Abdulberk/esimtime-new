import {
  Controller,
  Post,
  Body,
  Get,
  Query,
  Render,
  UseGuards,
  BadRequestException,
} from '@nestjs/common';
import { StripeService } from './stripe.service';
import { CurrentUser } from 'src/auth/decorators/current-user.decorator';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { RoleGuard } from 'src/auth/guards/role.guard';
import { Role } from '@prisma/client';
import { Roles } from 'src/auth/decorators/role.decorator';

@Controller('payment')
export class StripeController {
  constructor(private readonly stripeService: StripeService) {}

  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(Role.USER)
  @Post('create-checkout-session')
  async createCheckoutSession(
    @Body('amount') amount: number,
    @CurrentUser() userId: number,
  ) {
    if (amount < 0.5 || amount > 10000) {
      throw new BadRequestException('Amount must be between 0.5 and 10000');
    }

    const session = await this.stripeService.createCheckoutSession(
      userId,
      amount,
    );
    return session;
  }

  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(Role.ADMIN)
  @Get('transactions')
  async getTransactions() {
    return await this.stripeService.getAllTransactions();
  }

  @Get('verify-session')
  async verifySession(
    @Query('session_id') sessionId: string,
    @Query('user_id') userId: string,
  ) {
    try {
      const session = await this.stripeService.verifySession(
        sessionId,
        parseInt(userId, 10),
      );

      return {
        success: true,
        amount: session.amount_total / 100,
        userId: userId,
        message: 'Payment completed successfully',
      };
    } catch (error) {
      throw new BadRequestException(
        error.message || 'Payment verification failed',
      );
    }
  }

  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(Role.USER)
  @Get('user-transactions')
  async getUserTransactions(@CurrentUser() userId: number) {
    return await this.stripeService.getUserTransactions(userId);
  }

  @Get('success')
  @Render('success')
  async paymentSuccess(
    @Query('session_id') sessionId: string,
    @Query('user_id') userId: string,
  ) {
    try {
      const session = await this.stripeService.verifySession(
        sessionId,
        parseInt(userId, 10),
      );

      return {
        userId: userId,
        amount: session.amount_total / 100,
        success: true,
        message: 'Payment completed successfully',
      };
    } catch (error) {
      console.error('Payment verification error:', error);
      return {
        success: false,
        message: error.message || 'Payment verification failed',
      };
    }
  }

  @Get('failure')
  @Render('failed')
  async paymentFailed() {
    return {};
  }
}
