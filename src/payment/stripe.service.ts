import {
  BadRequestException,
  Inject,
  Injectable,
  InternalServerErrorException,
  UnauthorizedException,
} from '@nestjs/common';
import Stripe from 'stripe';
import { MODULE_OPTIONS_TOKEN } from './interfaces/stripe.module-definition';
import { StripeModuleOptions } from './interfaces/stripe-options.interface';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class StripeService {
  public readonly stripe: Stripe;
  constructor(
    @Inject(MODULE_OPTIONS_TOKEN) private options: StripeModuleOptions,
    private readonly configService: ConfigService
  ) {
    this.stripe = new Stripe(this.options.apiKey, this.options.options);
  }

  async verifySession(
    sessionId: string,
    userId: number,
  ): Promise<Stripe.Checkout.Session> {
    try {
      const session = await this.stripe.checkout.sessions.retrieve(sessionId);

      if (session.metadata?.userId !== userId.toString()) {
        throw new UnauthorizedException('This session does not belong to you');
      }

      if (session.payment_status !== 'paid') {
        throw new BadRequestException('Payment has not been completed');
      }

      return session;
    } catch (error) {
      if (error instanceof Stripe.errors.StripeError) {
        throw new BadRequestException('Invalid or expired session');
      }
      throw error;
    }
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
      success_url: `${baseUrl}/payment/success?session_id={CHECKOUT_SESSION_ID}&user_id=${userId}`,
      cancel_url: `${baseUrl}/payment/failure`,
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

  async getAllTransactions() {
    try {
      const charges = await this.stripe.charges.list({
        limit: 10,
      });

      return {
        success: true,
        transactions: charges.data.map((charge) => ({
          id: charge.id,
          amount: charge.amount / 100,
          currency: charge.currency,
          status: charge.status,
          created: new Date(charge.created * 1000),
          customer: charge.customer,
          paymentMethod: charge.payment_method,
          metadata: charge.metadata,
        })),
      };
    } catch (error) {
      throw new InternalServerErrorException('Failed to fetch transactions');
    }
  }
}
