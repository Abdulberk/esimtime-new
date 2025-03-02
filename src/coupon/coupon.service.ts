import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { DiscountType } from '@prisma/client';
import { CreateCouponDto } from './dto/create-coupon.dto';
import { UpdateCouponDto } from './dto/update-coupon.dto';

@Injectable()
export class CouponService {
  constructor(private readonly databaseService: DatabaseService) {}

  async getCouponByCode(code: string) {
    const coupon = await this.databaseService.prisma.coupon.findUnique({
      where: { code: code.toUpperCase() },
    });

    if (!coupon) {
      throw new NotFoundException(`Coupon with code ${code} not found`);
    }

    return coupon;
  }

  async validateCoupon(code: string, userId: number, cartTotal: number) {
    try {
      const coupon = await this.databaseService.prisma.coupon.findUnique({
        where: { code: code.toUpperCase() },
      });

      if (!coupon) {
        return { isValid: false, message: 'Coupon code not found' };
      }

      // Active check
      if (!coupon.isActive) {
        return { isValid: false, message: 'This coupon is inactive' };
      }

      // Date validity check
      const now = new Date();
      if (now < coupon.startDate || now > coupon.endDate) {
        return {
          isValid: false,
          message: 'This coupon has expired or is not yet valid',
        };
      }

      // Usage limit check
      if (coupon.usageLimit && coupon.usageCount >= coupon.usageLimit) {
        return {
          isValid: false,
          message: 'This coupon has reached its usage limit',
        };
      }

      // Minimum order amount check
      if (coupon.minOrderAmount && cartTotal < coupon.minOrderAmount) {
        return {
          isValid: false,
          message: `Minimum order amount of $${coupon.minOrderAmount} required for this coupon`,
        };
      }

      // User usage limit check
      if (coupon.userUsageLimit) {
        const userUsageCount =
          await this.databaseService.prisma.couponUsage.count({
            where: {
              couponId: coupon.id,
              userId,
            },
          });

        if (userUsageCount >= coupon.userUsageLimit) {
          return {
            isValid: false,
            message:
              'You have already used this coupon the maximum number of times',
          };
        }
      }

      return { isValid: true, coupon };
    } catch (error) {
      return { isValid: false, message: 'Error validating coupon' };
    }
  }

  async recordCouponUsage(
    couponCode: string,
    userId: number,
    orderAmount: number,
    discountAmount: number,
  ) {
    const coupon = await this.databaseService.prisma.coupon.findUnique({
      where: { code: couponCode.toUpperCase() },
    });

    if (!coupon) {
      throw new NotFoundException('Coupon not found');
    }

    await this.databaseService.prisma.$transaction([
      // Kullanım kaydı oluştur
      this.databaseService.prisma.couponUsage.create({
        data: {
          couponId: coupon.id,
          userId,
          orderAmount,
          discountAmount,
        },
      }),

      // Kupon kullanım sayısını artır
      this.databaseService.prisma.coupon.update({
        where: { id: coupon.id },
        data: { usageCount: { increment: 1 } },
      }),
    ]);
  }

  async createCoupon(data: CreateCouponDto) {
    // Kodun zaten var olup olmadığını kontrol et
    const existingCoupon = await this.databaseService.prisma.coupon.findUnique({
      where: { code: data.code.toUpperCase() },
    });

    if (existingCoupon) {
      throw new BadRequestException(
        `Coupon with code ${data.code} already exists`,
      );
    }

    // Yüzde indirimlerinin 0'den fazla olmamasını sağla
    if (
      data.discountType === DiscountType.PERCENTAGE &&
      data.discountAmount > 100
    ) {
      throw new BadRequestException('Percentage discount cannot exceed 100%');
    }

    // Yeni kuponu oluştur
    return this.databaseService.prisma.coupon.create({
      data: {
        ...data,
        code: data.code.toUpperCase(), // Kodu büyük harflere çevir
      },
    });
  }

  async updateCoupon(id: string, data: UpdateCouponDto) {
    // Kuponun varlığını kontrol et
    const coupon = await this.databaseService.prisma.coupon.findUnique({
      where: { id },
    });

    if (!coupon) {
      throw new NotFoundException(`Coupon with id ${id} not found`);
    }

    // Kod değişiyorsa, yeni kodun benzersiz olduğunu kontrol et
    if (data.code && data.code !== coupon.code) {
      const existingCoupon =
        await this.databaseService.prisma.coupon.findUnique({
          where: { code: data.code.toUpperCase() },
        });

      if (existingCoupon) {
        throw new BadRequestException(
          `Coupon with code ${data.code} already exists`,
        );
      }

      data.code = data.code.toUpperCase();
    }

    // Yüzde kontrolü
    if (
      data.discountType === DiscountType.PERCENTAGE &&
      data.discountAmount > 100
    ) {
      throw new BadRequestException('Percentage discount cannot exceed 100%');
    }

    // Kuponu güncelle
    return this.databaseService.prisma.coupon.update({
      where: { id },
      data,
    });
  }

  async deleteCoupon(id: string) {
    const coupon = await this.databaseService.prisma.coupon.findUnique({
      where: { id },
    });

    if (!coupon) {
      throw new NotFoundException(`Coupon with id ${id} not found`);
    }

    return this.databaseService.prisma.coupon.delete({
      where: { id },
    });
  }

  async getCoupons(includeInactive: boolean = false) {
    return this.databaseService.prisma.coupon.findMany({
      where: includeInactive ? {} : { isActive: true },
      orderBy: { createdAt: 'desc' },
    });
  }
}
