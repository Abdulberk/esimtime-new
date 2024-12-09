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

  async createBulkOrder(createBulkOrderDto: CreateBulkOrderDto) {
    const { items, userId } = createBulkOrderDto;
    const results = [];
    const errors = [];

    try {
      const user = await this.databaseService.prisma.user.findUnique({
        where: { id: userId },
        include: { balance: true },
      });

      const totalAmount = items.reduce(
        (sum, item) => sum + item.price * item.quantity,
        0,
      );

      if (!user?.balance || user.balance.balance < totalAmount) {
        throw new BadRequestException(
          `Insufficient balance. Required: ${totalAmount}`,
        );
      }

      const customerMayaId = await this.getCustomerMayaId(userId);

      const purchasePromises = items.flatMap((item) =>
        Array(item.quantity)
          .fill(null)
          .map((_, index) =>
            this.plansService
              .purchasePlan(
                userId,
                item.productId,
                true,
                {
                  tag: `${item.name}${item.quantity > 1 ? ` #${index + 1}` : ''}`,
                  region: item.region,
                  customer_id: customerMayaId,
                },
                undefined,
                undefined,
                false,
              )
              .catch((error) => ({
                error,
                item,
                index,
              })),
          ),
      );

      const CHUNK_SIZE = 3;
      const chunks = [];
      for (let i = 0; i < purchasePromises.length; i += CHUNK_SIZE) {
        chunks.push(purchasePromises.slice(i, i + CHUNK_SIZE));
      }

      for (const chunk of chunks) {
        const chunkResults = await Promise.all(chunk);

        for (const result of chunkResults) {
          if ('error' in result) {
            this.logger.error(
              `Failed to process order for product ${result.item.productId}: ${result.error.message}`,
            );
            errors.push({
              productId: result.item.productId,
              name: result.item.name,
              error: result.error.message,
            });
          } else {
            results.push(result);
          }
        }

        if (chunks.length > 1) {
          await new Promise((resolve) => setTimeout(resolve, 500));
        }
      }

      return {
        success: errors.length === 0,
        results,
        errors: errors.length > 0 ? errors : undefined,
        totalAmount,
        processedItems: results.length,
      };
    } catch (error) {
      this.logger.error(
        `Bulk order creation failed for user ${userId}: ${error.message}`,
        error.stack,
      );

      throw new InternalServerErrorException(
        'Failed to complete bulk order. Some items may have been processed.',
      );
    }
  }
}
