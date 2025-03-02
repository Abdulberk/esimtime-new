import {
  Injectable,
  NotFoundException,
  InternalServerErrorException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { Order } from '@prisma/client';
import { PlansService } from 'src/plans/plans.service';
import { CreateBulkOrderDto } from './dto/create-bulk-order.dto';
import { CustomerService } from 'src/customer/customer.service';
import { BulkOrderResult } from './types/order.types';

@Injectable()
export class OrderService {
  private readonly logger = new Logger(OrderService.name);
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly plansService: PlansService,
    private readonly customerService: CustomerService,
  ) {}

  async getOrdersByUserId(
    userId: number,
    page: number = 1,
    limit: number = 10,
  ) {
    try {
      const skip = (page - 1) * limit;

      const [orders, total] = await Promise.all([
        this.databaseService.prisma.order.findMany({
          where: { userId },
          skip,
          take: limit,
          include: {
            product: {
              include: {
                planType: true,
              },
            },
            user: {
              include: {
                balance: true,
              },
            },
          },
          orderBy: {
            createdAt: 'desc',
          },
        }),
        this.databaseService.prisma.order.count({ where: { userId } }),
      ]);

      if (!orders.length) {
        throw new NotFoundException('Bu kullanıcı için sipariş bulunamadı.');
      }

      return {
        data: orders,
        total,
        page,
        lastPage: Math.ceil(total / limit),
      };
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      } else {
        throw new InternalServerErrorException(
          'Siparişler getirilirken bir hata oluştu.',
        );
      }
    }
  }

  async getAllOrders(
    page: number = 1,
    limit: number = 10,
  ): Promise<{
    orders: Order[];
    total: number;
    page: number;
    lastPage: number;
  }> {
    try {
      const skip = (page - 1) * limit;

      const [orders, total] = await Promise.all([
        this.databaseService.prisma.order.findMany({
          skip,
          take: limit,
          orderBy: { createdAt: 'desc' },
          include: {
            product: true,
            user: true,
          },
        }),
        this.databaseService.prisma.order.count(),
      ]);

      if (!orders.length) {
        throw new NotFoundException('Sipariş bulunamadı.');
      }

      return {
        orders,
        total,
        page,
        lastPage: Math.ceil(total / limit),
      };
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      } else {
        throw new InternalServerErrorException(
          'Siparişler getirilirken bir hata oluştu.',
        );
      }
    }
  }

  private async getCustomerMayaId(userId: number): Promise<string> {
    try {
      const customer = await this.customerService.getCustomerByUserId(userId);
      if (!customer?.mayaId) {
        throw new BadRequestException('No customer ID found for this user');
      }
      return customer.mayaId;
    } catch (error) {
      this.logger.error(
        `Failed to get customer Maya ID for user ${userId}:`,
        error,
      );
      throw new BadRequestException('Unable to retrieve customer information');
    }
  }

  async createBulkOrder(
    createBulkOrderDto: CreateBulkOrderDto,
  ): Promise<BulkOrderResult> {
    const {
      items,
      userId,
      paymentMethod = 'balance',
      appliedCoupon,
    } = createBulkOrderDto;
    const results = [];
    const errors = [];

    try {
      const CHUNK_SIZE = 5;
      const CONCURRENT_CHUNKS = 2;

      await this.databaseService.prisma.$transaction(
        async (tx) => {
          // Toplam sepet tutarını hesapla
          const cartSubtotal = items.reduce(
            (sum, item) => sum + item.price * item.quantity,
            0,
          );

          // İndirimli toplam tutarı hesapla (kupon varsa)
          let discountAmount = 0;
          if (appliedCoupon) {
            discountAmount = appliedCoupon.discountAmount;
            this.logger.log(
              `Applied coupon: ${appliedCoupon.code}, Discount: $${discountAmount}`,
            );
          }

          const cartTotal = Math.max(0, cartSubtotal - discountAmount);

          // Bakiye kontrolü (bakiye ödeme yöntemi kullanılıyorsa)
          if (paymentMethod === 'balance') {
            const user = await tx.user.findUnique({
              where: { id: userId },
              include: { balance: true },
            });

            if (!user?.balance || user.balance.balance < cartTotal) {
              throw new BadRequestException(
                'Insufficient balance. Please top up your account.',
              );
            }
          }

          // Müşteri ID'sini al
          const customerMayaId = await this.getCustomerMayaId(userId);

          // İndirim oranını hesapla (eğer varsa)
          const discountRatio = appliedCoupon
            ? discountAmount / cartSubtotal
            : 0;

          // Satın alma isteklerini oluştur
          const purchasePromises = items.flatMap((item) => {
            // Bu ürünün tek biriminin indirimli fiyatını hesapla
            const originalPrice = item.price;
            const itemDiscount = appliedCoupon
              ? originalPrice * discountRatio
              : 0;
            const discountedPrice = Math.max(0, originalPrice - itemDiscount);

            return Array.from({ length: item.quantity }, (_, index) => ({
              userId,
              productId: item.productId,
              tag: `${item.name}${item.quantity > 1 ? ` #${index + 1}` : ''}`,
              region: item.region,
              customerMayaId,
              // Kupon indirimi uygulandığında orjinal fiyatı kaydet
              originalPrice: originalPrice,
              // İndirimli fiyatı kullan (planService bu fiyatı kullanacak)
              price: discountedPrice,
            }));
          });

          // Siparişleri işleme blocklarına böl
          const chunks = [];
          for (let i = 0; i < purchasePromises.length; i += CHUNK_SIZE) {
            chunks.push(purchasePromises.slice(i, i + CHUNK_SIZE));
          }

          // Her bloğu işle
          for (let i = 0; i < chunks.length; i += CONCURRENT_CHUNKS) {
            const currentChunks = chunks.slice(i, i + CONCURRENT_CHUNKS);

            await Promise.all(
              currentChunks.map(async (chunk) => {
                const chunkResults = await Promise.all(
                  chunk.map(async (purchase) => {
                    try {
                      // purchasePlan'e indirimli fiyatı kullanarak çağrı yap

                      return await this.plansService.purchasePlan(
                        purchase.userId,
                        purchase.productId,
                        true,
                        {
                          tag: purchase.tag,
                          region: purchase.region,
                          customer_id: purchase.customerMayaId,
                        },
                        undefined,
                        undefined,
                        false,
                        paymentMethod,
                        purchase.price, // İndirimli fiyat purchase.price içinde saklanıyor
                      );
                    } catch (error) {
                      return {
                        error,
                        item: { productId: purchase.productId },
                      };
                    }
                  }),
                );

                // Sonuçları işle
                for (const result of chunkResults) {
                  if ('error' in result) {
                    this.logger.error(
                      `Failed to process order for product ${result.item.productId}: ${result.error.message}`,
                    );
                    errors.push({
                      productId: result.item.productId,
                      error: result.error.message,
                    });
                  } else {
                    results.push(result);
                  }
                }
              }),
            );

            // Rate limiting için kısa bir bekleme
            if (i + CONCURRENT_CHUNKS < chunks.length) {
              await new Promise((resolve) => setTimeout(resolve, 300));
            }
          }

          // Kupon kullanımını kaydet (eğer varsa ve başarılıysa)
          if (appliedCoupon && results.length > 0) {
            try {
              const coupon = await tx.coupon.findUnique({
                where: { code: appliedCoupon.code },
              });

              if (coupon) {
                // Kupon kullanım kaydı oluştur
                await tx.couponUsage.create({
                  data: {
                    couponId: coupon.id,
                    userId,
                    orderAmount: cartSubtotal,
                    discountAmount: discountAmount,
                  },
                });

                // Kupon kullanım sayacını artır
                await tx.coupon.update({
                  where: { id: coupon.id },
                  data: { usageCount: { increment: 1 } },
                });

                this.logger.log(
                  `Recorded coupon usage for ${coupon.code}, new count: ${coupon.usageCount + 1}`,
                );
              }
            } catch (error) {
              this.logger.error(
                `Failed to record coupon usage: ${error.message}`,
                error.stack,
              );
              // Kupon kaydı oluşturma hatası sipariş işlemini etkilememeli
            }
          }
        },
        {
          timeout: 90000,
          maxWait: 60000,
        },
      );

    
      return {
        success: errors.length === 0,
        results,
        errors: errors.length > 0 ? errors : undefined,
        totalAmount: results.reduce((sum, r) => sum + r.order.amount, 0),
        processedItems: results.length,

        appliedCoupon: appliedCoupon
          ? {
              code: appliedCoupon.code,
              discountAmount: appliedCoupon.discountAmount,
              discountType: appliedCoupon.discountType,
            }
          : undefined,
      };
    } catch (error) {
      this.logger.error(
        `Bulk order creation failed for user ${userId}: ${error.message}`,
        error.stack,
      );

      if (error instanceof BadRequestException) {
        throw error;
      }

      throw new InternalServerErrorException(
        'Failed to complete bulk order. Some items may have been processed.',
      );
    }
  }


}
