// src/cart/cart.service.ts
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { RedisService } from '@app/common/redis/redis.service';
import { Cart, CartItem } from './types/cart';
import { DatabaseService } from 'src/database/database.service';
import { RedisPrefixEnum } from '@app/common/redis/enums/redis-prefix.enum';
import { OrderService } from 'src/order/order.service';

@Injectable()
export class CartService {
  constructor(
    private readonly redisService: RedisService,
    private readonly databaseService: DatabaseService,
    private readonly orderService: OrderService,
  ) {}

  private getCartKey(userId: number): string {
    return `user:${userId}:cart`;
  }

  async getCart(userId: number): Promise<Cart> {
    const cartKey = this.getCartKey(userId);
    const cartData = await this.redisService.get(RedisPrefixEnum.CART, cartKey);
    return cartData
      ? JSON.parse(cartData)
      : { items: [], total: 0, itemCount: 0 };
  }

  async addToCart(
    userId: number,
    productId: number,
    quantity: number = 1,
  ): Promise<Cart> {
    const product =
      await this.databaseService.prisma.productTemplate.findUnique({
        where: { id: productId },
      });

    if (!product) {
      throw new NotFoundException('Product not found');
    }

    const cart = await this.getCart(userId);
    const existingItemIndex = cart.items.findIndex(
      (item) => item.productId === productId,
    );

    if (existingItemIndex > -1) {
      cart.items[existingItemIndex].quantity += quantity;
    } else {
      const cartItem: CartItem = {
        productId: product.id,
        quantity,
        price: product.price,
        name: product.templateName,
        image: product.primaryImageUrl,
        planType: product.planTypeId,
        validityDays: product.validityDays,
        maxDataAllowance: product.maxDataAllowance,
        region: product.region,
        templateGroup: product.templateGroup,
        validCountry: product.validCountry,
      };
      cart.items.push(cartItem);
    }

    cart.total = this.calculateTotal(cart.items);
    cart.itemCount = this.calculateItemCount(cart.items);

    await this.redisService.set(
      RedisPrefixEnum.CART,
      this.getCartKey(userId),
      JSON.stringify(cart),
      3600 * 24,
    );

    return cart;
  }

  async updateQuantity(
    userId: number,
    productId: number,
    quantity: number,
  ): Promise<Cart> {
    const cart = await this.getCart(userId);
    const itemIndex = cart.items.findIndex(
      (item) => item.productId === productId,
    );

    if (itemIndex === -1) {
      throw new NotFoundException('Product not found in cart');
    }

    if (quantity <= 0) {
      cart.items.splice(itemIndex, 1);
    } else {
      cart.items[itemIndex].quantity = quantity;
    }

    cart.total = this.calculateTotal(cart.items);
    cart.itemCount = this.calculateItemCount(cart.items);

    await this.redisService.set(
      RedisPrefixEnum.CART,
      this.getCartKey(userId),
      JSON.stringify(cart),
    );

    return cart;
  }

  async removeFromCart(userId: number, productId: number): Promise<Cart> {
    const cart = await this.getCart(userId);
    cart.items = cart.items.filter((item) => item.productId !== productId);
    cart.total = this.calculateTotal(cart.items);
    cart.itemCount = this.calculateItemCount(cart.items);

    await this.redisService.set(
      RedisPrefixEnum.CART,
      this.getCartKey(userId),
      JSON.stringify(cart),
    );

    return cart;
  }

  async clearCart(userId: number): Promise<void> {
    await this.redisService.delete(
      RedisPrefixEnum.CART,
      this.getCartKey(userId),
    );
  }

  private calculateTotal(items: CartItem[]): number {
    return Number(
      items
        .reduce((sum, item) => sum + item.price * item.quantity, 0)
        .toFixed(2),
    );
  }

  private calculateItemCount(items: CartItem[]): number {
    return items.reduce((sum, item) => sum + item.quantity, 0);
  }

  async checkout(userId: number): Promise<any> {
    const cart = await this.getCart(userId);

    if (cart.items.length === 0) {
      throw new BadRequestException('Cart is empty');
    }

    try {
      const orderResult = await this.orderService.createBulkOrder({
        items: cart.items.map((item) => ({
          productId: item.productId,
          quantity: item.quantity,
          name: item.name,
          price: item.price,
          region: item.region,
        })),
        userId: userId, 
      });

      await this.clearCart(userId);

      return {
        success: true,
        orders: orderResult.results,
        totalAmount: orderResult.totalAmount,
        processedItems: orderResult.processedItems,
      };
    } catch (error) {
      throw new BadRequestException(
        error.message || 'Failed to process checkout',
      );
    }
  }
}
