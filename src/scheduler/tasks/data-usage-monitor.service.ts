// src/scheduler/tasks/data-usage-monitor.service.ts
import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { DatabaseService } from '../../database/database.service';
import { InjectQueue } from '@nestjs/bull';
import { Queue } from 'bull';

@Injectable()
export class DataUsageMonitorService {
  private readonly logger = new Logger(DataUsageMonitorService.name);

  constructor(
    private readonly databaseService: DatabaseService,
    @InjectQueue('notifications') private readonly notificationsQueue: Queue,
  ) {}

  @Cron(CronExpression.EVERY_HOUR, {
    name: 'data-usage-monitor',
    timeZone: 'Europe/Istanbul',
  })
  async checkDataUsageThresholds() {
    this.logger.log('Checking data usage thresholds for notifications...');

    try {
      const plans = await this.databaseService.prisma.plan.findMany({
        where: {
          status: 'ACTIVE',
        },
        include: {
          user: {
            include: {
              communicationSettings: true,
            },
          },
          planType: true,
        },
      });

      this.logger.log(`Found ${plans.length} active plans to check`);

      for (const plan of plans) {
        if (!plan.user?.communicationSettings?.dataUsageAlerts) {
          continue;
        }

        const settings = plan.user.communicationSettings;
        const usagePercent = plan.dataBytesUsedPercent || 0;

        if (usagePercent >= settings.dataUsageThreshold) {
          const recentActivity =
            await this.databaseService.prisma.userActivity.findFirst({
              where: {
                userId: plan.userId,
                action: 'DATA_USAGE_NOTIFICATION',
                details: {
                  path: ['planId'],
                  equals: plan.id,
                },
                createdAt: {
                  gte: new Date(Date.now() - 24 * 60 * 60 * 1000),
                },
              },
            });

          if (!recentActivity) {
            const planName = plan.planType?.name || 'Your data plan';

            await this.notificationsQueue.add(
              'data-usage-alert',
              {
                userId: plan.userId,
                planId: plan.id,
                usagePercent: Math.round(usagePercent),
                planName,
              },
              {
                attempts: 3,
                backoff: {
                  type: 'exponential',
                  delay: 5000,
                },
                removeOnComplete: true,
              },
            );

            this.logger.log(
              `Queued data usage alert for user ${plan.userId}, plan ${plan.id}: ${Math.round(usagePercent)}%`,
            );
          }
        }
      }
    } catch (error) {
      this.logger.error(
        `Error checking data usage thresholds: ${error.message}`,
        error.stack,
      );
    }
  }
}
