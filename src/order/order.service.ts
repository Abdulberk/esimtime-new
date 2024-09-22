import {
  Injectable,
  NotFoundException,
  InternalServerErrorException,
  BadRequestException,
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { Order } from '@prisma/client';

@Injectable()
export class OrderService {
  constructor(private readonly databaseService: DatabaseService) {}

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
            product: true,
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
}
