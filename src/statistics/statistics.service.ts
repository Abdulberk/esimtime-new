import { Injectable } from '@nestjs/common';
import { OrderStatus, PlanStatus } from '@prisma/client';
import { DatabaseService } from 'src/database/database.service';

@Injectable()
export class StatisticsService {
  constructor(private readonly databaseService: DatabaseService) {}

  convertBigIntAndDateToString(value: any): any {
    if (typeof value === 'bigint') {
      return value.toString();
    } else if (value instanceof Date) {
      return value.toISOString();
    } else if (Array.isArray(value)) {
      return value.map((item) => this.convertBigIntAndDateToString(item));
    } else if (typeof value === 'object' && value !== null) {
      return Object.fromEntries(
        Object.entries(value).map(([key, val]) => [
          key,
          this.convertBigIntAndDateToString(val),
        ]),
      );
    }
    return value;
  }

  private async calculateSalesSum(
    durationInDays: number,
    currency: string,
  ): Promise<number> {
    const result = await this.databaseService.client.order.aggregate({
      _sum: {
        amount: true,
      },
      where: {
        createdAt: {
          gte: new Date(Date.now() - durationInDays * 24 * 60 * 60 * 1000),
        },
        currency,
        status: OrderStatus.COMPLETED,
      },
      cacheStrategy: {
        ttl: 60,
      },
    });

    return result._sum.amount || 0;
  }

  private async calculateDataUsage(durationInDays: number): Promise<number> {
    const result = await this.databaseService.client.order.findMany({
      where: {
        createdAt: {
          gte: new Date(Date.now() - durationInDays * 24 * 60 * 60 * 1000),
        },
        status: OrderStatus.COMPLETED,
      },
      include: {
        product: {
          include: {
            planType: {
              include: {
                plans: {
                  select: {
                    dataQuotaBytes: true,
                  },
                },
              },
            },
          },
        },
      },
      cacheStrategy: {
        ttl: 60,
      },
    });

    const totalDataQuotaBytes = result.reduce((total, order) => {
      const productDataQuotaBytes = order.product?.planType?.plans?.reduce(
        (planTotal, plan) => planTotal + Number(plan.dataQuotaBytes),
        0,
      );

      return total + (productDataQuotaBytes || 0);
    }, 0);

    return totalDataQuotaBytes / (1024 * 1024 * 1024);
  }

  private async calculateAverageUsageRateUSD(
    durationInDays: number,
  ): Promise<number> {
    const result = await this.databaseService.client.order.findMany({
      where: {
        createdAt: {
          gte: new Date(Date.now() - durationInDays * 24 * 60 * 60 * 1000),
        },
        status: OrderStatus.COMPLETED,
      },
      include: {
        product: {
          include: {
            planType: {
              include: {
                plans: {
                  select: {
                    dataQuotaBytes: true,
                  },
                },
              },
            },
          },
        },
      },
      cacheStrategy: {
        ttl: 60,
      },
    });

    const { totalSalesUSD, totalDataQuotaBytes } = result.reduce(
      (totals, order) => {
        const productDataQuotaBytes = order.product?.planType?.plans?.reduce(
          (planTotal, plan) => planTotal + Number(plan.dataQuotaBytes),
          0,
        );

        totals.totalSalesUSD += Number(order.amount);
        totals.totalDataQuotaBytes += productDataQuotaBytes || 0;
        return totals;
      },
      { totalSalesUSD: 0, totalDataQuotaBytes: 0 },
    );

    return totalDataQuotaBytes > 0
      ? totalSalesUSD / (totalDataQuotaBytes / (1024 * 1024 * 1024))
      : 0;
  }

  async getTotalCustomers(): Promise<number> {
    return this.databaseService.client.user.count({
      cacheStrategy: {
        ttl: 60,
      },
    });
  }

  async getNewCustomersLast24h(): Promise<number> {
    return this.databaseService.client.user.count({
      where: {
        createdAt: {
          gte: new Date(Date.now() - 24 * 60 * 60 * 1000),
        },
      },
      cacheStrategy: {
        ttl: 60,
      },
    });
  }

  async getTotalSalesUSDLast30Days(): Promise<number> {
    return this.calculateSalesSum(30, 'USD');
  }

  async getTotalSalesUSDLast24Hours(): Promise<number> {
    return this.calculateSalesSum(1, 'USD');
  }

  async getTotalSalesGBLast30Days(): Promise<number> {
    return this.calculateDataUsage(30);
  }

  async getTotalSalesGBLast24Hours(): Promise<number> {
    return this.calculateDataUsage(1);
  }

  async getAverageUsageRateUSDLast24Hours(): Promise<number> {
    return this.calculateAverageUsageRateUSD(1);
  }

  async getAverageUsageRateUSDLast30Days(): Promise<number> {
    return this.calculateAverageUsageRateUSD(30);
  }

  async getActivePlansByRecentUsage(): Promise<any[]> {
    const activePlans = await this.databaseService.client.plan.findMany({
      where: {
        status: PlanStatus.ACTIVE,
      },
      orderBy: {
        updatedAt: 'desc',
      },
      include: {
        esim: true,
        user: {
          select: { id: true, email: true },
        },
      },
      cacheStrategy: {
        ttl: 60,
      },
    });

    return this.convertBigIntAndDateToString(activePlans);
  }

  async getMetrics(): Promise<any> {
    const [
      totalCustomers,
      newCustomersLast24h,
      totalSalesUSDLast30Days,
      totalSalesUSDLast24Hours,
      totalSalesGBLast30Days,
      totalSalesGBLast24Hours,
      averageUsageRateUSDLast24Hours,
      averageUsageRateUSDLast30Days,
      activePlansByRecentUsage,
    ] = await Promise.all([
      this.getTotalCustomers(),
      this.getNewCustomersLast24h(),
      this.getTotalSalesUSDLast30Days(),
      this.getTotalSalesUSDLast24Hours(),
      this.getTotalSalesGBLast30Days(),
      this.getTotalSalesGBLast24Hours(),
      this.getAverageUsageRateUSDLast24Hours(),
      this.getAverageUsageRateUSDLast30Days(),
      this.getActivePlansByRecentUsage(),
    ]);

    return {
      totalCustomers,
      newCustomersLast24h,
      totalSalesUSDLast30Days,
      totalSalesUSDLast24Hours,
      totalSalesGBLast30Days,
      totalSalesGBLast24Hours,
      averageUsageRateUSDLast24Hours,
      averageUsageRateUSDLast30Days,
      activePlansByRecentUsage,
    };
  }
}
