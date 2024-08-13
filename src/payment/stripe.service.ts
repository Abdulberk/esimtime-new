import { Inject, Injectable } from '@nestjs/common';
import Stripe from 'stripe';
import { MODULE_OPTIONS_TOKEN } from './interfaces/stripe.module-definition';
import { StripeModuleOptions } from './interfaces/stripe-options.interface';
import { ConfigService } from '@nestjs/config';
@Injectable()
export class StripeService {
  public readonly stripe: Stripe;
  constructor(
    @Inject(MODULE_OPTIONS_TOKEN) private options: StripeModuleOptions,
    private readonly configService: ConfigService,
  ) {
    this.stripe = new Stripe(this.options.apiKey, this.options.options);
  }

  async createCheckoutSession(
    userId: number,
    amount: number,
  ): Promise<{ session: Stripe.Checkout.Session }> {
    const baseUrl = this.configService.get<string>('PAYMENT_SUCCESS_BASE_URL');
    const session = await this.stripe.checkout.sessions.create({
      payment_method_types: ['card'],
      line_items: [
        {
          price_data: {
            currency: 'try',
            product_data: {
              name: 'Account Balance Top-up',
            },
            unit_amount: amount * 100,
          },
          quantity: 1,
        },
      ],
      mode: 'payment',
      success_url: `${baseUrl}/success?session_id={CHECKOUT_SESSION_ID}&user_id=${userId}`,
      cancel_url: 'http://localhost:3000/cancel',
      metadata: {
        userId: userId.toString(),
        amount: amount.toString(),
      },
    });

    return { session };
  }

  constructEvent(payload: Buffer, sig: string, secret: string) {
    return this.stripe.webhooks.constructEvent(payload, sig, secret);
  }
}
