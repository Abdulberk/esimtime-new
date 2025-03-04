// src/checkout/checkout.service.ts
import { Injectable, BadRequestException } from '@nestjs/common';
import { RedisService } from '@app/common/redis/redis.service';
import { RedisPrefixEnum } from '@app/common/redis/enums/redis-prefix.enum';
import { OrderService } from '../order/order.service';
import { CartService } from '../cart/cart.service';
import { v4 as uuidv4 } from 'uuid';
import * as crypto from 'crypto';
import { CheckoutSession } from './interface/checkout-session.interface';
import { CheckoutStatus } from './enums/checkout-status.enum';
import { CheckoutResponse } from './interface/checkout-response.interface';
import { Logger } from '@nestjs/common';
import { OrderResult } from 'src/order/types/order.types';
import { DatabaseService } from 'src/database/database.service';
import { PaymentMethod } from 'src/order/dto/create-bulk-order.dto';

@Injectable()
export class CheckoutService {
  private readonly logger = new Logger(CheckoutService.name);

  constructor(
    private readonly redisService: RedisService,
    private readonly orderService: OrderService,
    private readonly cartService: CartService,
    private readonly databaseService: DatabaseService,
  ) {}

  private getSessionKey(sessionId: string): string {
    return `checkout:session:${sessionId}`;
  }

  private getSuccessTokenKey(orderId: number): string {
    return `checkout:success:${orderId}`;
  }

  async processCheckout(
    userId: number,
    sessionId: string,
    paymentMethod: PaymentMethod = PaymentMethod.BALANCE,
  ): Promise<CheckoutResponse> {
    const session = await this.validateSession(sessionId);
    if (!session) {
      throw new BadRequestException('Invalid or expired checkout session');
    }

    try {
      await this.updateSessionStatus(sessionId, CheckoutStatus.PROCESSING);

      const cart = await this.cartService.getCart(userId);

      if (!cart.items.length) {
        throw new BadRequestException('Cart is empty');
      }

      const orderResult = await this.orderService.createBulkOrder({
        items: cart.items.map((item) => ({
          productId: item.productId,
          quantity: item.quantity,
          name: item.name,
          price: item.price,
          region: item.region,
        })),
        userId,
        paymentMethod,
        appliedCoupon: cart.appliedCoupon 
      });

      if (orderResult.results.length > 0) {
        const successToken = await this.createSuccessToken(
          orderResult.results[0].order.id,
        );

        await this.cartService.clearCart(userId);
        await this.updateSessionStatus(sessionId, CheckoutStatus.COMPLETED);
        const userData = await this.getUserData(userId);
        // OrderResult'ı CheckoutResponse formatına dönüştür
        const formattedOrders = orderResult.results.map((result) => ({
          order: {
            id: result.order.id,
            userId: result.order.userId,
            productId: result.order.productId,
            amount: result.order.amount,
            currency: result.order.currency,
            status: result.order.status,
            createdAt: result.order.createdAt,
            updatedAt: result.order.updatedAt,
          },
          plan: {
            id: result.plan.id,
            userId: userId,
            mayaId: result.plan.mayaId,
            customerId: result.plan.customerId,
            esimId: result.plan.esimId,
            planTypeId: result.plan.planTypeId,
            status: result.plan.status,
            autoRecharge: false,
            startTime: result.plan.startTime,
            endTime: result.plan.endTime || null,
            dateActivated: null,
            networkStatus: 'PENDING',
            dataQuotaBytes: result.plan.dataQuotaBytes.toString(),
            dataBytesRemaining: result.plan.dataBytesRemaining.toString(),
            dataBytesUsedPercent: null,
            countriesEnabled: result.plan.countriesEnabled,
            price: result.plan.price,
            createdAt: new Date(),
            updatedAt: new Date(),
          },
          user: userData,
          message: 'Order processed successfully',
        }));

        const checkoutResponse: CheckoutResponse = {
          success: true,
          orders: formattedOrders,
          totalAmount: orderResult.totalAmount,
          processedItems: orderResult.processedItems,
          successToken,
        };

        await this.redisService.set(
          RedisPrefixEnum.CHECKOUT_RESULT,
          `checkout:${sessionId}:result`,
          JSON.stringify(checkoutResponse),
          1800,
        );

        return checkoutResponse;
      }

      throw new BadRequestException('No orders were processed');
    } catch (error) {
      await this.updateSessionStatus(sessionId, CheckoutStatus.FAILED);
      this.logger.error(
        `Checkout failed for session ${sessionId}: ${error.message}`,
        error.stack,
      );
      throw new BadRequestException(
        error.message || 'Failed to process checkout',
      );
    }
  }

  private async getUserData(userId: number) {
    const user = await this.databaseService.prisma.user.findUnique({
      where: { id: userId },
      include: {
        balance: true,
      },
    });

    return {
      balance: user?.balance
        ? {
            id: user.balance.id,
            userId: user.balance.userId,
            balance: user.balance.balance,
            createdAt: user.balance.createdAt,
            updatedAt: user.balance.updatedAt,
          }
        : {
            id: 0,
            userId,
            balance: 0,
            createdAt: new Date(),
            updatedAt: new Date(),
          },
      name: user?.name || '',
    };
  }

  async createSuccessToken(orderId: number): Promise<string> {
    const token = crypto.randomBytes(32).toString('hex');

    await this.redisService.set(
      RedisPrefixEnum.CHECKOUT_TOKEN,
      this.getSuccessTokenKey(orderId),
      token,
      900,
    );

    return token;
  }

  async validateSession(sessionId: string): Promise<CheckoutSession | null> {
    const sessionData = await this.redisService.get(
      RedisPrefixEnum.CHECKOUT_SESSION,
      this.getSessionKey(sessionId),
    );

    if (!sessionData) return null;

    const session: CheckoutSession = JSON.parse(sessionData);

    if (new Date() > new Date(session.expiresAt)) {
      await this.redisService.delete(
        RedisPrefixEnum.CHECKOUT_SESSION,
        this.getSessionKey(sessionId),
      );
      return null;
    }

    return session;
  }

  private async updateSessionStatus(
    sessionId: string,
    status: CheckoutStatus,
  ): Promise<void> {
    const session = await this.validateSession(sessionId);
    if (session) {
      session.status = status;
      await this.redisService.set(
        RedisPrefixEnum.CHECKOUT_SESSION,
        this.getSessionKey(sessionId),
        JSON.stringify(session),
      );
    }
  }

  async verifySuccessToken(orderId: number, token: string): Promise<boolean> {
    const storedToken = await this.redisService.get(
      RedisPrefixEnum.CHECKOUT_TOKEN,
      this.getSuccessTokenKey(orderId),
    );

    console.log(
      'Looking for token with key:',
      this.getSuccessTokenKey(orderId),
    );
    console.log('Stored token:', storedToken);
    console.log('Received token:', token);

    return storedToken === token;
  }

  async getSessionByIdempotencyKey(
    idempotencyKey: string,
  ): Promise<CheckoutSession | null> {
    const sessionId = await this.redisService.get(
      RedisPrefixEnum.CHECKOUT_SESSION,
      this.getIdempotencyKey(idempotencyKey),
    );

    if (!sessionId) return null;

    return this.validateSession(sessionId);
  }

  async createSession(
    userId: number,
    idempotencyKey?: string,
  ): Promise<CheckoutSession> {
    const cart = await this.cartService.getCart(userId);

    if (cart.items.length === 0) {
      throw new BadRequestException('Cart is empty');
    }

    const sessionId = uuidv4();

    const session: CheckoutSession = {
      id: sessionId,
      userId,
      cartId: this.cartService.getCartKey(userId),
      status: CheckoutStatus.PENDING,
      idempotencyKey: idempotencyKey || crypto.randomBytes(16).toString('hex'),
      createdAt: new Date(),
      expiresAt: new Date(Date.now() + 30 * 60 * 1000),
      totalAmount: cart.total,
      itemCount: cart.itemCount,
    };

    await this.redisService.set(
      RedisPrefixEnum.CHECKOUT_SESSION,
      this.getSessionKey(sessionId),
      JSON.stringify(session),
      1800,
    );

    if (idempotencyKey) {
      await this.redisService.set(
        RedisPrefixEnum.CHECKOUT_SESSION,
        this.getIdempotencyKey(idempotencyKey),
        sessionId,
        1800,
      );
    }

    return session;
  }

  private getIdempotencyKey(key: string): string {
    return `checkout:idempotency:${key}`;
  }
  async getCheckoutResult(sessionId: string): Promise<CheckoutResponse | null> {
    const session = await this.validateSession(sessionId);
    if (!session) return null;

    if (session.status === CheckoutStatus.COMPLETED) {
      const cachedResult = await this.redisService.get(
        RedisPrefixEnum.CHECKOUT_RESULT,
        `checkout:${sessionId}:result`,
      );

      if (cachedResult) {
        return JSON.parse(cachedResult);
      }

      const orderResult = await this.orderService.getOrdersByUserId(
        session.userId,
        1,
        1,
      );

      if (orderResult && orderResult.data.length > 0) {
        const plan = await this.databaseService.prisma.plan.findFirst({
          where: {
            userId: session.userId,
          },
          include: {
            esim: true,
            user: {
              include: {
                balance: true,
              },
            },
          },
          orderBy: {
            createdAt: 'desc',
          },
        });

        const orders = orderResult.data.map((order) => ({
          order: {
            id: order.id,
            userId: order.userId,
            productId: order.productId,
            amount: order.amount,
            currency: order.currency,
            status: order.status,
            createdAt: order.createdAt,
            updatedAt: order.updatedAt,
          },
          plan: plan
            ? {
                id: plan.id,
                userId: plan.userId,
                mayaId: plan.mayaId,
                customerId: plan.customerId,
                esimId: plan.esimId,
                planTypeId: plan.planTypeId,
                status: plan.status,
                autoRecharge: plan.autoRecharge,
                startTime: plan.startTime,
                endTime: plan.endTime,
                dateActivated: plan.dateActivated,
                networkStatus: plan.networkStatus || 'NOT_ACTIVE',
                dataQuotaBytes: plan.dataQuotaBytes?.toString() || '0',
                dataBytesRemaining: plan.dataBytesRemaining?.toString() || '0',
                dataBytesUsedPercent: plan.dataBytesUsedPercent,
                countriesEnabled: plan.countriesEnabled,
                price: plan.price,
                createdAt: plan.createdAt,
                updatedAt: plan.updatedAt,
              }
            : null,
          user: {
            balance: {
              id: order.user?.balance?.id || 0,
              userId: order.userId,
              balance: order.user?.balance?.balance || 0,
              createdAt: order.user?.balance?.createdAt || order.createdAt,
              updatedAt: order.user?.balance?.updatedAt || order.updatedAt,
            },
            name: order.user?.name || '',
          },
          message: 'Plan successfully retrieved.',
        }));

        const checkoutResponse = {
          success: true,
          orders,
          totalAmount: session.totalAmount,
          processedItems: session.itemCount,
        };

        await this.redisService.set(
          RedisPrefixEnum.CHECKOUT_RESULT,
          `checkout:${sessionId}:result`,
          JSON.stringify(checkoutResponse),
          1800,
        );

        return checkoutResponse;
      }
    }

    return null;
  }
}
