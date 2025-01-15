import { Controller, Post, RawBodyRequest, Req, Res } from '@nestjs/common';
import { Request, Response } from 'express';
import { ConfigService } from '@nestjs/config';
import Stripe from 'stripe';
import { ModuleRef } from '@nestjs/core';
import { StripeService } from 'src/payment/stripe.service';
import { UserService } from '../user/user.service';
import { NotificationService } from 'src/notification/notification.service';
import { NotificationType } from 'src/notification/dto/notification-payload.dto';
import { EmailTemplates } from 'src/notification/email/enums/templates.enum';
import { Prisma } from '@prisma/client';
import { LoggerService } from '@app/common';
import { PlansService } from 'src/plans/plans.service';
import { CheckoutService } from 'src/checkout/checkout.service';
import { PaymentMethod } from 'src/order/dto/create-bulk-order.dto';

export type UserWithBalance = Prisma.UserGetPayload<{
  include: { balance: true };
}>;

@Controller('webhook')
export class WebhookController {
  constructor(
    private readonly configService: ConfigService,
    private readonly stripeService: StripeService,
    private readonly userService: UserService,
    private readonly notificationService: NotificationService,
    private readonly logger: LoggerService,
    private readonly plansService: PlansService,
    private readonly checkoutService: CheckoutService,
  ) {}

  @Post('stripe')
  async handleStripeWebhook(
    @Req() request: RawBodyRequest<Request>,
    @Res() response: Response,
  ) {
    try {
      console.log('Webhook received at:', new Date().toISOString());
      console.log(
        'Stripe-Signature header:',
        request.headers['stripe-signature'],
      );

      const sig = request.headers['stripe-signature'];
      const endpointSecret = this.configService.get<string>(
        'STRIPE_WEBHOOK_SECRET',
      );

      console.log('Environment:', process.env.NODE_ENV);
      console.log('Using endpoint secret:', endpointSecret);
      console.log('Raw body exists:', !!request.rawBody);
      console.log('Raw body length:', request.rawBody?.length);

      let event: Stripe.Event;
      try {
        event = this.stripeService.constructEvent(
          request.rawBody as Buffer,
          sig as string,
          endpointSecret,
        );
      } catch (err) {
        console.error('Webhook signature verification failed:', {
          error: err.message,
          code: err.code,
          type: err.type,
          stack: err.stack,
        });
        return response.status(400).send(`Webhook Error: ${err.message}`);
      }

      console.log('Event constructed successfully:', {
        type: event.type,
        id: event.id,
      });

      if (event.type === 'checkout.session.completed') {
        const session = event.data.object as Stripe.Checkout.Session;
        console.log('Processing checkout session:', {
          id: session.id,
          metadata: session.metadata,
          amount: session.amount_total,
          status: session.payment_status,
        });

        try {
          switch (session.metadata.type) {
            case 'top_up':
              console.log('Processing top-up payment');
              await this.handleTopUp(session);
              console.log('Top-up completed successfully');
              break;

            case 'plan_purchase':
              console.log('Processing plan purchase');
              await this.handlePlanPurchase(session);
              console.log('Plan purchase completed successfully');
              break;

            case 'bulk_purchase':
              console.log('Processing bulk purchase');
              await this.handleBulkPurchase(session);
              console.log('Bulk purchase completed successfully');
              break;

            default:
              console.warn('Unknown payment type:', session.metadata.type);
          }

          return response.json({ received: true });
        } catch (error) {
          console.error('Payment processing error:', {
            error: error.message,
            stack: error.stack,
            sessionId: session.id,
            metadata: session.metadata,
          });
          return response.status(200).json({
            received: true,
            error: error.message,
          });
        }
      }

      if (event.type === 'payment_intent.payment_failed') {
        const paymentIntent = event.data.object as Stripe.PaymentIntent;
        const failedUserId = paymentIntent.metadata.user_id;

        console.error('Payment failed:', {
          userId: failedUserId,
          paymentIntentId: paymentIntent.id,
          amount: paymentIntent.amount,
        });

        try {
          const user = await this.userService.findById(parseInt(failedUserId));
          if (user) {
            await this.sendFailureNotification(user, paymentIntent);
            console.log('Failure notification sent successfully');
          }
        } catch (error) {
          console.error('Failed to send failure notification:', {
            error: error.message,
            userId: failedUserId,
          });
        }

        return response.redirect(this.getFailureRedirectUrl(paymentIntent));
      }

      console.log('Unhandled event type:', event.type);
      return response.json({ received: true });
    } catch (error) {
      console.error('Unhandled webhook error:', {
        error: error.message,
        stack: error.stack,
      });
      return response.status(500).json({ error: 'Internal server error' });
    }
  }

  private async handleTopUp(session: Stripe.Checkout.Session) {
    try {
      const userId = parseInt(session.metadata.userId);
      const amount = session.amount_total / 100;

      this.logger.debug('Processing top-up:', {
        userId,
        amount,
        sessionId: session.id,
      });

      const updatedUser = await this.userService.updateUserBalance(
        userId,
        amount,
      );
      this.logger.debug('Balance updated successfully:', {
        userId,
        newBalance: updatedUser.balance?.balance,
      });

      await this.sendTopUpNotification(updatedUser, amount, session.id);
      this.logger.debug('Top-up notification sent successfully');

      return updatedUser;
    } catch (error) {
      this.logger.error('Top-up processing error:', {
        error: error.message,
        stack: error.stack,
        sessionId: session.id,
      });
      throw error;
    }
  }

  private async handlePlanPurchase(session: Stripe.Checkout.Session) {
    try {
      console.log('Processing plan purchase:', session.metadata);

      const userId = parseInt(session.metadata.userId);
      const productId = parseInt(session.metadata.productId);
      const createEsim = session.metadata.createEsim === 'true';
      const autoRecharge = session.metadata.autoRecharge === 'true';
      const esimDetails = JSON.parse(session.metadata.esimDetails || '{}');
      const existingEsimIccid = session.metadata.existingEsimIccid || undefined;
      const start_time = session.metadata.start_time || undefined;

      console.log('Parsed purchase details:', {
        userId,
        productId,
        createEsim,
        autoRecharge,
        esimDetails,
        existingEsimIccid,
        start_time,
      });

      const result = await this.plansService.purchasePlan(
        userId,
        productId,
        createEsim,
        esimDetails,
        existingEsimIccid,
        start_time,
        autoRecharge,
        'card',
      );

      console.log('Plan purchase result:', result);

      const user = await this.userService.findById(userId);
      if (user) {
        await this.sendPlanPurchaseNotification(
          user,
          session.amount_total / 100,
          session.id,
          result,
        );
        console.log('Purchase notification sent');
      }

      return result;
    } catch (error) {
      console.error('Plan purchase processing error:', {
        error: error.message,
        stack: error.stack,
        sessionId: session.id,
        metadata: session.metadata,
      });
      throw error;
    }
  }

  private async handleBulkPurchase(session: Stripe.Checkout.Session) {
    try {
      console.log('Processing bulk purchase:', session.metadata);

      const userId = parseInt(session.metadata.userId);
      const checkoutSessionId = session.metadata.checkoutSessionId;
    

      const result = await this.checkoutService.processCheckout(
        userId,
        checkoutSessionId,
        PaymentMethod.CARD,
      );

   

      console.log('Bulk purchase result:', result);

      const user = await this.userService.findById(userId);
      if (user) {
        await this.sendBulkPurchaseNotification(
          user,
          session.amount_total / 100,
          session.id,
          result,
        );
        console.log('Bulk purchase notification sent');
      }

      return result;
    } catch (error) {
      console.error('Bulk purchase processing error:', {
        error: error.message,
        stack: error.stack,
        sessionId: session.id,
        metadata: session.metadata,
      });
      throw error;
    }
  }

  private async sendTopUpNotification(
    user: UserWithBalance,
    amount: number,
    transactionId: string,
  ) {
    try {
      await this.notificationService.sendNotification({
        recipient: user.email,
        subject: 'Payment Successful - Your Account Has Been Topped Up',
        message: 'Your payment has been processed successfully',
        type: NotificationType.EMAIL,
        template: EmailTemplates.PAYMENT_SUCCESS,
        context: {
          name: user.name,
          amount,
          transactionId,
          date: new Date().toLocaleString('tr-TR'),
          paymentMethod: 'Credit Card',
          newBalance: user.balance?.balance || 0,
          logoUrl: this.configService.get('APP_LOGO_URL'),
          supportUrl: this.configService.get('SUPPORT_URL'),
          year: new Date().getFullYear(),
        },
      });
      this.logger.debug('Top-up notification sent successfully');
    } catch (error) {
      this.logger.error('Failed to send top-up notification:', {
        error: error.message,
        userId: user.id,
        amount,
      });
      throw error;
    }
  }

  private async sendPlanPurchaseNotification(
    user: any,
    amount: number,
    transactionId: string,
    purchaseResult: any,
  ) {
    try {
      await this.notificationService.sendNotification({
        recipient: user.email,
        subject: 'Plan Purchase Successful',
        message: 'Your plan purchase has been completed successfully',
        type: NotificationType.EMAIL,
        template: EmailTemplates.PLAN_PURCHASE_SUCCESS,
        context: {
          name: user.name,
          amount,
          transactionId,
          date: new Date().toLocaleString('tr-TR'),
          paymentMethod: 'Credit Card',
          planDetails: purchaseResult.plan,
          logoUrl: this.configService.get('APP_LOGO_URL'),
          supportUrl: this.configService.get('SUPPORT_URL'),
          year: new Date().getFullYear(),
        },
      });
      this.logger.debug('Plan purchase notification sent successfully');
    } catch (error) {
      this.logger.error('Failed to send plan purchase notification:', {
        error: error.message,
        userId: user.id,
        amount,
      });
      throw error;
    }
  }

  private async sendBulkPurchaseNotification(
    user: any,
    amount: number,
    transactionId: string,
    purchaseResult: any,
  ) {
    try {
      await this.notificationService.sendNotification({
        recipient: user.email,
        subject: 'Bulk Purchase Successful',
        message: 'Your bulk purchase has been completed successfully',
        type: NotificationType.EMAIL,
        template: EmailTemplates.PLAN_PURCHASE_SUCCESS,
        context: {
          name: user.name,
          amount,
          transactionId,
          date: new Date().toLocaleString('tr-TR'),
          paymentMethod: 'Credit Card',
          purchaseDetails: purchaseResult,
          logoUrl: this.configService.get('APP_LOGO_URL'),
          supportUrl: this.configService.get('SUPPORT_URL'),
          year: new Date().getFullYear(),
        },
      });
      this.logger.debug('Bulk purchase notification sent successfully');
    } catch (error) {
      this.logger.error('Failed to send bulk purchase notification:', {
        error: error.message,
        userId: user.id,
        amount,
      });
      throw error;
    }
  }

  private async sendFailureNotification(
    user: any,
    paymentIntent: Stripe.PaymentIntent,
  ) {
    return this.notificationService.sendNotification({
      recipient: user.email,
      subject: 'Payment Failed',
      message: 'Your payment has failed',
      type: NotificationType.EMAIL,
      template: EmailTemplates.PAYMENT_FAILED,
      context: {
        name: user.name,
        amount: paymentIntent.amount / 100,
        date: new Date().toLocaleString('tr-TR'),
        supportUrl: this.configService.get('SUPPORT_URL'),
      },
    });
  }

  private getFailureRedirectUrl(paymentIntent: Stripe.PaymentIntent): string {
    return (
      `${this.configService.get('FRONTEND_URL')}/payment/failure?` +
      `session_id=${paymentIntent.id}&` +
      `user_id=${paymentIntent.metadata.user_id}&` +
      `amount=${paymentIntent.amount}`
    );
  }
}
