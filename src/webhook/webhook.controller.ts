import { Controller, Post, RawBodyRequest, Req, Res } from '@nestjs/common';
import { Request, Response } from 'express';
import { ConfigService } from '@nestjs/config';
import Stripe from 'stripe';
import { StripeService } from 'src/payment/stripe.service';
import { UserService } from '../user/user.service';
import { NotificationService } from 'src/notification/notification.service';
import { NotificationType } from 'src/notification/dto/notification-payload.dto';
import { EmailTemplates } from 'src/notification/email/enums/templates.enum';
import { Prisma } from '@prisma/client';
import { LoggerService } from '@app/common';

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
  ) {}

  @Post('stripe')
  async handleStripeWebhook(
    @Req() request: RawBodyRequest<Request>,
    @Res() response: Response,
  ) {
    this.logger.log('Webhook received');
    const sig = request.headers['stripe-signature'];
    const endpointSecret = this.configService.get<string>(
      'STRIPE_WEBHOOK_SECRET',
    );

    let event: Stripe.Event;

    try {
      event = this.stripeService.constructEvent(
        request.rawBody as Buffer,
        sig as string,
        endpointSecret,
      );
      this.logger.debug(`Webhook event type: ${event.type}`);
    } catch (err) {
      this.logger.error(
        `Webhook signature verification failed: ${err.message}`,
      );
      return response.status(400).send(`Webhook Error: ${err.message}`);
    }

    if (event.type === 'checkout.session.completed') {
      try {
        const session = event.data.object as Stripe.Checkout.Session;
        const userId = session.metadata.userId;
        const amount = session.amount_total / 100;

        this.logger.log(
          `Processing payment for user ${userId} with amount ${amount}`,
        );

        const updatedUser = (await this.userService.updateUserBalance(
          parseInt(userId),
          amount,
        )) as UserWithBalance;

        this.logger.debug('Balance updated successfully', {
          userId: updatedUser.id,
          newBalance: updatedUser.balance?.balance,
        });

        this.logger.log('Preparing to send notification email');

        await this.notificationService
          .sendNotification({
            recipient: updatedUser.email,
            subject: 'Payment Successful - Your Account Has Been Topped Up',
            message: 'Your payment has been processed successfully',
            type: NotificationType.EMAIL,
            template: EmailTemplates.PAYMENT_SUCCESS,
            context: {
              name: updatedUser.name,
              amount: amount,
              transactionId: session.id,
              date: new Date().toLocaleString('tr-TR'),
              paymentMethod: 'Credit Card',
              newBalance: updatedUser.balance?.balance || 0,
              logoUrl: this.configService.get('APP_LOGO_URL'),
              supportUrl: this.configService.get('SUPPORT_URL'),
              year: new Date().getFullYear(),
            },
          })
          .then(() => {
            this.logger.log('Payment notification email sent successfully');
          })
          .catch((error) => {
            this.logger.error(
              'Failed to process payment or send notification',
              {
                error: error.message,
                stack: error.stack,
                userId,
                amount,
              },
            );
          });

        console.log('Email sent successfully');
      } catch (error) {
        console.error('Webhook processing error:', error);
        return response.status(500).send('Webhook processing failed');
      }
    }

    if (event.type === 'payment_intent.payment_failed') {
      const paymentIntent = event.data.object as Stripe.PaymentIntent;
      const failedUserId = paymentIntent.metadata.user_id;
      console.log(`Payment failed for user ID: ${failedUserId}`);

      response.redirect(
        `http://localhost:3000/payment/failure?session_id=${paymentIntent.id}&user_id=${failedUserId}&amount=${paymentIntent.amount}`,
      );
      return;
    }

    if (event.type === 'charge.failed') {
      response.redirect(`http://localhost:3000/payment/failure`);
      return;
    }

    return response.send({ received: true });
  }
}
