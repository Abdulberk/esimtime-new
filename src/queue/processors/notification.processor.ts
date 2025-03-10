// src/queue/processors/notification.processor.ts
import { Process, Processor } from '@nestjs/bull';
import { Job } from 'bull';
import { Injectable, Logger, Inject, forwardRef } from '@nestjs/common';
import { NotificationService } from '../../notification/notification.service';
import { DatabaseService } from '../../database/database.service';

@Injectable()
@Processor('notifications')
export class NotificationProcessor {
  private readonly logger = new Logger(NotificationProcessor.name);

  constructor(
    @Inject(forwardRef(() => NotificationService))
    private readonly notificationService: NotificationService,
    private readonly databaseService: DatabaseService,
  ) {}

  @Process('data-usage-alert')
  async handleDataUsageAlert(job: Job) {
    try {
      const { userId, planId, usagePercent, planName } = job.data;

      this.logger.log(
        `Processing data usage alert for user ${userId}, plan ${planId}: ${usagePercent}%`,
      );

      await this.notificationService.notifyUserForPlanThreshold(
        userId,
        usagePercent,
      );

      await this.databaseService.prisma.userActivity.create({
        data: {
          userId: userId,
          action: 'DATA_USAGE_NOTIFICATION',
          details: {
            planId,
            usagePercent,
            planName,
            timestamp: new Date().toISOString(),
          },
        },
      });

      this.logger.log(
        `Successfully sent usage alert to user ${userId} for plan ${planId}: ${usagePercent}%`,
      );
      return { success: true };
    } catch (error) {
      this.logger.error(
        `Error processing data usage alert: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }
}
