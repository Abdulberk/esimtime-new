import { Controller, Post, RawBodyRequest, Req, Res } from '@nestjs/common';
import { Request, Response } from 'express';
import { ConfigService } from '@nestjs/config';
import Stripe from 'stripe';
import { StripeService } from 'src/payment/stripe.service';
import { UserService } from '../user/user.service';

@Controller('webhook')
export class WebhookController {
  constructor(
    private readonly configService: ConfigService,
    private readonly stripeService: StripeService,
    private readonly userService: UserService,
  ) {}

  @Post('stripe')
  async handleStripeWebhook(
    @Req() request: RawBodyRequest<Request>,
    @Res() response: Response,
  ) {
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
    } catch (err) {
      console.log(`Webhook Error: ${err.message}`);
      return response.status(400).send(`Webhook Error: ${err.message}`);
    }

    if (event.type === 'checkout.session.completed') {
      const session = event.data.object as Stripe.Checkout.Session;
      const userId = session.metadata.userId;
      const amount = session.amount_total / 100;

      await this.userService.updateUserBalance(parseInt(userId), amount);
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
