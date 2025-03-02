import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { RedisService } from '@app/common/redis/redis.service';
import { Cart, CartItem } from './types/cart';
import { DatabaseService } from 'src/database/database.service';
import { RedisPrefixEnum } from '@app/common/redis/enums/redis-prefix.enum';
import { OrderService } from 'src/order/order.service';
import { CouponService } from 'src/coupon/coupon.service';
import { DiscountType } from '@prisma/client';

@Injectable()
export class CartService {
  private readonly logger = new Logger(CartService.name);

  constructor(
    private readonly redisService: RedisService,
    private readonly databaseService: DatabaseService,
    private readonly orderService: OrderService,
    private readonly couponService: CouponService,
  ) {}

  getCartKey(userId: number): string {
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

    // Subtotal hesapla
    cart.subtotal = this.calculateTotal(cart.items);

    // Kupon varsa, indirim oranını tekrar hesapla
    if (cart.appliedCoupon) {
      const validationResult = await this.couponService.validateCoupon(
        cart.appliedCoupon.code,
        userId,
        cart.subtotal,
      );

      if (validationResult.isValid && validationResult.coupon) {
        // Kupon hala geçerliyse, indirimi yeniden hesapla
        cart.appliedCoupon.discountAmount = this.calculateDiscount(
          cart.subtotal,
          validationResult.coupon.discountType,
          validationResult.coupon.discountAmount,
          validationResult.coupon.maxDiscount,
        );
      } else {
        // Kupon artık geçerli değilse, kaldır
        delete cart.appliedCoupon;
      }
    }

    // Total'i yeniden hesapla (indirimli veya indirimsiz)
    cart.total = cart.appliedCoupon
      ? Math.max(0, cart.subtotal - cart.appliedCoupon.discountAmount)
      : cart.subtotal;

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

    // Subtotal hesapla
    cart.subtotal = this.calculateTotal(cart.items);

    // Kupon varsa, indirim oranını tekrar hesapla
    if (cart.appliedCoupon) {
      const validationResult = await this.couponService.validateCoupon(
        cart.appliedCoupon.code,
        userId,
        cart.subtotal,
      );

      if (validationResult.isValid && validationResult.coupon) {
        // Kupon hala geçerliyse, indirimi yeniden hesapla
        cart.appliedCoupon.discountAmount = this.calculateDiscount(
          cart.subtotal,
          validationResult.coupon.discountType,
          validationResult.coupon.discountAmount,
          validationResult.coupon.maxDiscount,
        );
      } else {
        // Kupon artık geçerli değilse, kaldır
        delete cart.appliedCoupon;
      }
    }

    // Total'i yeniden hesapla (indirimli veya indirimsiz)
    cart.total = cart.appliedCoupon
      ? Math.max(0, cart.subtotal - cart.appliedCoupon.discountAmount)
      : cart.subtotal;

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

    // Subtotal hesapla
    cart.subtotal = this.calculateTotal(cart.items);

    // Kupon varsa, indirim oranını tekrar hesapla
    if (cart.appliedCoupon) {
      const validationResult = await this.couponService.validateCoupon(
        cart.appliedCoupon.code,
        userId,
        cart.subtotal,
      );

      if (validationResult.isValid && validationResult.coupon) {
        // Kupon hala geçerliyse, indirimi yeniden hesapla
        cart.appliedCoupon.discountAmount = this.calculateDiscount(
          cart.subtotal,
          validationResult.coupon.discountType,
          validationResult.coupon.discountAmount,
          validationResult.coupon.maxDiscount,
        );
      } else {
        // Kupon artık geçerli değilse, kaldır
        delete cart.appliedCoupon;
      }
    }

    // Total'i yeniden hesapla (indirimli veya indirimsiz)
    cart.total = cart.appliedCoupon
      ? Math.max(0, cart.subtotal - cart.appliedCoupon.discountAmount)
      : cart.subtotal;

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

  // Kupon uygulama işlevi
  async applyCoupon(userId: number, couponCode: string): Promise<Cart> {
    const cart = await this.getCart(userId);

    if (cart.items.length === 0) {
      throw new BadRequestException('Cannot apply coupon to an empty cart');
    }

    // Sepet tutarını hesapla
    const cartTotal = this.calculateTotal(cart.items);

    // Kuponu doğrula
    const validationResult = await this.couponService.validateCoupon(
      couponCode,
      userId,
      cartTotal,
    );

    if (!validationResult.isValid) {
      throw new BadRequestException(validationResult.message);
    }

    const coupon = validationResult.coupon;

    // İndirim tutarını hesapla
    const discountAmount = this.calculateDiscount(
      cartTotal,
      coupon.discountType,
      coupon.discountAmount,
      coupon.maxDiscount,
    );

    // Sepeti güncelle
    cart.subtotal = cartTotal;
    cart.appliedCoupon = {
      code: coupon.code,
      discountType: coupon.discountType,
      discountAmount: discountAmount,
    };
    cart.total = Math.max(0, cartTotal - discountAmount);

    // Sepeti kaydet
    await this.redisService.set(
      RedisPrefixEnum.CART,
      this.getCartKey(userId),
      JSON.stringify(cart),
      3600 * 24,
    );

    return cart;
  }

  // Kuponu kaldırma işlevi
  async removeCoupon(userId: number): Promise<Cart> {
    const cart = await this.getCart(userId);

    if (!cart.appliedCoupon) {
      throw new BadRequestException('No coupon applied to this cart');
    }

    // Kupon bilgilerini kaldır
    delete cart.appliedCoupon;

    // Toplam tutarı güncelle
    cart.total = cart.subtotal || this.calculateTotal(cart.items);

    // Sepeti kaydet
    await this.redisService.set(
      RedisPrefixEnum.CART,
      this.getCartKey(userId),
      JSON.stringify(cart),
      3600 * 24,
    );

    return cart;
  }

  // Toplam fiyat hesaplama
  private calculateTotal(items: CartItem[]): number {
    return Number(
      items
        .reduce((sum, item) => sum + item.price * item.quantity, 0)
        .toFixed(2),
    );
  }

  // Toplam ürün sayısı hesaplama
  private calculateItemCount(items: CartItem[]): number {
    return items.reduce((sum, item) => sum + item.quantity, 0);
  }

  // İndirim hesaplama
  private calculateDiscount(
    subtotal: number,
    discountType: string,
    discountAmount: number,
    maxDiscount?: number,
  ): number {
    let discount = 0;

    if (discountType === DiscountType.PERCENTAGE) {
      discount = (subtotal * discountAmount) / 100;

      // Maksimum indirim sınırını kontrol et
      if (maxDiscount && discount > maxDiscount) {
        discount = maxDiscount;
      }
    } else if (discountType === DiscountType.FIXED_AMOUNT) {
      discount = discountAmount > subtotal ? subtotal : discountAmount;
    }

    return Number(discount.toFixed(2));
  }

  async checkout(userId: number): Promise<any> {
    const cart = await this.getCart(userId);
    if (cart.items.length === 0) {
      throw new BadRequestException('Cart is empty');
    }

    try {
      // Ödeme işlemini başlat
      const orderResult = await this.orderService.createBulkOrder({
        items: cart.items.map((item) => ({
          productId: item.productId,
          quantity: item.quantity,
          name: item.name,
          price: item.price,
          region: item.region,
        })),
        userId: userId,
        appliedCoupon: cart.appliedCoupon,
      });

      // Kupon kullanıldıysa, kullanım kaydını oluştur
      if (cart.appliedCoupon) {
        await this.couponService.recordCouponUsage(
          cart.appliedCoupon.code,
          userId,
          cart.subtotal,
          cart.appliedCoupon.discountAmount,
        );
      }

      // Sepeti temizle
      await this.clearCart(userId);

      return {
        success: true,
        orders: orderResult.results,
        totalAmount: orderResult.totalAmount,
        processedItems: orderResult.processedItems,
        discountAmount: cart.appliedCoupon
          ? cart.appliedCoupon.discountAmount
          : 0,
      };
    } catch (error) {
      throw new BadRequestException(
        error.message || 'Failed to process checkout',
      );
    }
  }
}
