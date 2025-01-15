import {
  BadRequestException,
  Inject,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import Stripe from 'stripe';
import { MODULE_OPTIONS_TOKEN } from './interfaces/stripe.module-definition';
import { StripeModuleOptions } from './interfaces/stripe-options.interface';
import { ConfigService } from '@nestjs/config';
import { PurchasePlanDTO } from 'src/plans/dto/purchase-plan.dto';
import { DatabaseService } from 'src/database/database.service';
import { CartItem } from 'src/cart/types/cart';

@Injectable()
export class StripeService {
  public readonly stripe: Stripe;

  constructor(
    @Inject(MODULE_OPTIONS_TOKEN) private options: StripeModuleOptions,
    private readonly configService: ConfigService,
    private readonly databaseService: DatabaseService,
  ) {
    this.stripe = new Stripe(this.options.apiKey, this.options.options);
  }

  async getUserTransactions(userId: number) {
    try {
      const sessions = await this.stripe.checkout.sessions.list({
        limit: 10,
        expand: ['data.payment_intent'],
      });

      const userSessions = sessions.data.filter(
        (session) =>
          session.metadata?.userId === userId.toString() &&
          session.payment_status === 'paid',
      );

      const transactions = await Promise.all(
        userSessions.map(async (session) => {
          try {
            if (!session.payment_intent) {
              return null;
            }

            const paymentIntent =
              typeof session.payment_intent === 'string'
                ? await this.stripe.paymentIntents.retrieve(
                    session.payment_intent,
                  )
                : session.payment_intent;

            if (!paymentIntent.latest_charge) {
              return null;
            }

            const charge = await this.stripe.charges.retrieve(
              paymentIntent.latest_charge as string,
            );

            return {
              id: charge.id,
              amount: charge.amount / 100,
              currency: charge.currency,
              status: charge.status,
              created: new Date(charge.created * 1000),
              paymentMethod: charge.payment_method_details?.type || 'unknown',
              description: charge.description || 'Account Top-up',
              receipt_url: charge.receipt_url,
              metadata: session.metadata,
            };
          } catch (error) {
            console.error('Error processing transaction:', error);
            return null;
          }
        }),
      );

      const validTransactions = transactions.filter(
        (transaction): transaction is NonNullable<typeof transaction> =>
          transaction !== null,
      );

      return {
        success: true,
        transactions: validTransactions,
      };
    } catch (error) {
      console.error('Error fetching user transactions:', error);
      throw new InternalServerErrorException(
        'Failed to fetch user transactions',
      );
    }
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
            currency: 'usd',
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
        type: 'top_up',
      },
    });

    return { session };
  }

  async createPlanCheckoutSession(
    userId: number,
    productId: number,
    purchaseDetails: PurchasePlanDTO,
  ): Promise<Stripe.Checkout.Session> {
    const product =
      await this.databaseService.prisma.productTemplate.findUnique({
        where: { id: productId },
      });

    if (!product) {
      throw new NotFoundException('Product not found');
    }

    const baseUrl = this.configService.get<string>('PAYMENT_SUCCESS_BASE_URL');

    const session = await this.stripe.checkout.sessions.create({
      payment_method_types: ['card'],
      line_items: [
        {
          price_data: {
            currency: 'usd',
            product_data: {
              name: product.templateName,
            },
            unit_amount: Math.round(product.price * 100),
          },
          quantity: 1,
        },
      ],
      mode: 'payment',
      success_url: `${baseUrl}/payment/plan-success?session_id={CHECKOUT_SESSION_ID}&user_id=${userId}`,
      cancel_url: `${baseUrl}/payment/failure`,
      metadata: {
        userId: userId.toString(),
        productId: productId.toString(),
        type: 'plan_purchase',
        createEsim: purchaseDetails.createEsim.toString(),
        autoRecharge: purchaseDetails.autoRecharge?.toString(),
        esimDetails: JSON.stringify(purchaseDetails.esimDetails),
        existingEsimIccid: purchaseDetails.existingEsimIccid,
        start_time: purchaseDetails.start_time,
      },
    });

    return session;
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

  async createBulkCheckoutSession(
    userId: number,
    items: CartItem[],
    checkoutSessionId: string,
  ): Promise<Stripe.Checkout.Session> {
    const baseUrl = this.configService.get<string>('PAYMENT_SUCCESS_BASE_URL');
  
    const lineItems = items.map(item => ({
      price_data: {
        currency: 'usd',
        product_data: {
          name: item.name,
          description: `Region: ${item.region}`,
        },
        unit_amount: Math.round(item.price * 100),
      },
      quantity: item.quantity,
    }));
  
    const session = await this.stripe.checkout.sessions.create({
      payment_method_types: ['card'],
      line_items: lineItems,
      mode: 'payment',
      success_url: `${baseUrl}/payment/checkout-success?session_id={CHECKOUT_SESSION_ID}&user_id=${userId}&checkout_session_id=${checkoutSessionId}`,
      cancel_url: `${baseUrl}/payment/failure`,
      metadata: {
        userId: userId.toString(),
        type: 'bulk_purchase',
        checkoutSessionId,
      },
    });
  
    return session;
  }
}
