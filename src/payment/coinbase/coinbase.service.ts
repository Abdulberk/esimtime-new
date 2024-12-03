import {
  Injectable,
  Inject,
  InternalServerErrorException,
  BadRequestException,
  UnauthorizedException,
} from '@nestjs/common';
import { Client, resources, Webhook } from 'coinbase-commerce-node';
import { MODULE_OPTIONS_TOKEN } from './interfaces/coinbase.module-definition';
import { CoinbaseModuleOptions } from './interfaces/coinbase-options.interface';
import { DatabaseService } from 'src/database/database.service';
import { ConfigService } from '@nestjs/config';
import { CoinbaseEvent, CoinbaseCharge } from 'src/webhook/coinbase/types';

const { Charge } = resources;

@Injectable()
export class CoinbaseService {
  private readonly client: typeof Client;

  constructor(
    @Inject(MODULE_OPTIONS_TOKEN) private options: CoinbaseModuleOptions,
    private readonly databaseService: DatabaseService,
    private readonly configService: ConfigService,
  ) {
    Client.init(this.options.apiKey);
    this.client = Client;
  }

  async createCharge(userId: number, amount: number) {
    try {
      const baseUrl = this.configService.get<string>(
        'PAYMENT_SUCCESS_BASE_URL',
      );

      const charge = await Charge.create({
        name: 'Account Balance Top-up',
        description: 'Add funds to your account via cryptocurrency',
        pricing_type: 'fixed_price',
        local_price: {
          amount: amount.toString(),
          currency: 'USD',
        },
        metadata: {
          userId: userId.toString(),
          amount: amount.toString(),
          type: 'crypto_top_up',
        },
        redirect_url: `${baseUrl}/payment/success?charge_id={CHARGE_ID}&user_id=${userId}`,
        cancel_url: `${baseUrl}/payment/failure`,
      });

      const chargeData = charge as unknown as CoinbaseCharge;

      await this.databaseService.prisma.cryptoPayment.create({
        data: {
          chargeId: chargeData.id,
          userId,
          amount,
          status: 'PENDING',
          metadata: JSON.parse(JSON.stringify(chargeData)),
        },
      });

      return {
        success: true,
        charge: {
          id: chargeData.id,
          hostedUrl: chargeData.hosted_url,
          status: chargeData.status,
          pricing: chargeData.pricing,
          payments: chargeData.payments,
          addresses: chargeData.addresses,
          createdAt: chargeData.created_at,
          expiresAt: chargeData.expires_at,
        },
      };
    } catch (error) {
      console.error('Coinbase charge creation error:', error);
      throw new InternalServerErrorException(
        'Failed to create crypto payment charge',
      );
    }
  }

  async getCharge(chargeId: string) {
    try {
      const charge = await Charge.retrieve(chargeId);
      return { success: true, charge: charge as unknown as CoinbaseCharge };
    } catch (error) {
      console.error('Coinbase charge retrieval error:', error);
      throw new BadRequestException('Failed to retrieve charge');
    }
  }

  async verifyCharge(chargeId: string, userId: number) {
    try {
      const charge = (await Charge.retrieve(
        chargeId,
      )) as unknown as CoinbaseCharge;

      if (charge.metadata?.userId !== userId.toString()) {
        throw new UnauthorizedException('This charge does not belong to you');
      }

      if (charge.status !== 'COMPLETED') {
        throw new BadRequestException('Payment has not been completed');
      }

      return { success: true, charge };
    } catch (error) {
      if (
        error instanceof UnauthorizedException ||
        error instanceof BadRequestException
      ) {
        throw error;
      }
      throw new InternalServerErrorException('Failed to verify charge');
    }
  }

  async handleWebhook(rawBody: string, signature: string) {
    try {
      const event = Webhook.verifyEventBody(
        rawBody,
        signature,
        this.options.webhookSecret,
      ) as unknown as CoinbaseEvent;

      switch (event.type) {
        case 'charge:created':
          await this.handleChargeCreated(event.data);
          break;
        case 'charge:confirmed':
          await this.handleChargeConfirmed(event.data);
          break;
        case 'charge:failed':
          await this.handleChargeFailed(event.data);
          break;
        case 'charge:delayed':
          await this.handleChargeDelayed(event.data);
          break;
        case 'charge:pending':
          await this.handleChargePending(event.data);
          break;
        case 'charge:resolved':
          await this.handleChargeResolved(event.data);
          break;
        default:
          console.log(`Unhandled event type: ${event.type}`);
      }

      return {
        success: true,
        chargeId: event.data.id,
        type: event.type,
        data: event.data,
      };
    } catch (error) {
      console.error('Webhook processing error:', error);
      throw new InternalServerErrorException('Failed to process webhook');
    }
  }

  private async handleChargeCreated(data: CoinbaseCharge) {
    await this.databaseService.prisma.cryptoPayment.update({
      where: { chargeId: data.id },
      data: {
        status: 'PENDING',
        metadata: JSON.parse(
          JSON.stringify({
            ...data,
            createdAt: new Date(),
          }),
        ),
      },
    });
  }

  private async handleChargeConfirmed(data: CoinbaseCharge) {
    const userId = parseInt(data.metadata.userId);
    const amount = parseFloat(data.pricing.local.amount);

    await this.databaseService.prisma.$transaction(async (prisma) => {
      await prisma.cryptoPayment.update({
        where: { chargeId: data.id },
        data: {
          status: 'COMPLETED',
          metadata: JSON.parse(
            JSON.stringify({
              ...data,
              confirmedAt: new Date(),
            }),
          ),
        },
      });

      const accountBalance = await prisma.accountBalance.findUnique({
        where: { userId },
      });

      if (accountBalance) {
        await prisma.accountBalance.update({
          where: { userId },
          data: {
            balance: accountBalance.balance + amount,
          },
        });
      } else {
        await prisma.accountBalance.create({
          data: {
            userId,
            balance: amount,
          },
        });
      }

      await prisma.invoice.create({
        data: {
          userId,
          invoiceDate: new Date(),
          dueDate: new Date(),
          totalAmount: amount,
          currency: 'USD',
          paymentMethod: 'CRYPTO',
          paymentReference: data.id,
          items: {
            create: [
              {
                description: 'Crypto Payment',
                startDate: new Date(),
                quantity: 1,
                rate: amount,
                total: amount,
              },
            ],
          },
        },
      });
    });
  }

  private async handleChargeFailed(data: CoinbaseCharge) {
    await this.databaseService.prisma.cryptoPayment.update({
      where: { chargeId: data.id },
      data: {
        status: 'FAILED',
        metadata: JSON.parse(
          JSON.stringify({
            ...data,
            failedAt: new Date(),
          }),
        ),
      },
    });
  }

  private async handleChargeDelayed(data: CoinbaseCharge) {
    await this.databaseService.prisma.cryptoPayment.update({
      where: { chargeId: data.id },
      data: {
        status: 'DELAYED',
        metadata: JSON.parse(
          JSON.stringify({
            ...data,
            delayedAt: new Date(),
          }),
        ),
      },
    });
  }

  private async handleChargePending(data: CoinbaseCharge) {
    await this.databaseService.prisma.cryptoPayment.update({
      where: { chargeId: data.id },
      data: {
        status: 'PENDING',
        metadata: JSON.parse(
          JSON.stringify({
            ...data,
            pendingAt: new Date(),
          }),
        ),
      },
    });
  }

  private async handleChargeResolved(data: CoinbaseCharge) {
    await this.databaseService.prisma.cryptoPayment.update({
      where: { chargeId: data.id },
      data: {
        status: 'RESOLVED',
        metadata: JSON.parse(
          JSON.stringify({
            ...data,
            resolvedAt: new Date(),
          }),
        ),
      },
    });
  }

  async getUserCryptoTransactions(userId: number) {
    try {
      const transactions =
        await this.databaseService.prisma.cryptoPayment.findMany({
          where: { userId },
          orderBy: { createdAt: 'desc' },
        });

      return {
        success: true,
        transactions: transactions.map((tx) => ({
          id: tx.chargeId,
          amount: tx.amount,
          status: tx.status,
          createdAt: tx.createdAt,
          metadata: tx.metadata,
        })),
      };
    } catch (error) {
      console.error('Error fetching user crypto transactions:', error);
      throw new InternalServerErrorException(
        'Failed to fetch user crypto transactions',
      );
    }
  }
}
