// src/queue/processors/notification.processor.ts
import { Process, Processor } from '@nestjs/bull';
import { Job } from 'bull';
import { Injectable, Logger, Inject, forwardRef } from '@nestjs/common';
import { NotificationService } from '../../notification/notification.service';
import { DatabaseService } from '../../database/database.service';
import { NotificationType } from 'src/notification/dto/notification-payload.dto';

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

  // src/queue/processors/notification.processor.ts içine ekleyin
  @Process('user-message')
  async handleUserMessage(job: Job) {
    const { userId, messageId } = job.data;

    try {
      // UserMessage'ı getir
      const message = await this.databaseService.prisma.userMessage.findUnique({
        where: { id: messageId },
        include: { user: true },
      });

      if (!message) {
        throw new Error(`Message with ID ${messageId} not found`);
      }

      // Email gönderilmesi gerekiyorsa
      if (message.sendEmail && message.user.email) {
        await this.notificationService.sendNotification({
          recipient: message.user.email,
          subject: message.subject,
          message: message.content,
          type: NotificationType.EMAIL,
        });
      }

      // SMS gönderilmesi gerekiyorsa
      if (message.sendSms && message.user.phone) {
        await this.notificationService.sendNotification({
          recipient: message.user.phone,
          message: message.content,
          type: NotificationType.SMS,
        });
      }

      if (message.sendInApp) {
        await this.databaseService.prisma.userNotification.create({
          data: {
            userId: message.userId,
            title: message.subject,
            content: message.content,
            isRead: false,
          }
        });
      }

      // Mesaj durumunu güncelle
      await this.databaseService.prisma.userMessage.update({
        where: { id: messageId },
        data: { status: 'SENT' },
      });
    } catch (error) {
      // Hata durumunda mesajı failed olarak işaretle
      await this.databaseService.prisma.userMessage.update({
        where: { id: messageId },
        data: { status: 'FAILED' },
      });
      throw error;
    }
  }
}
