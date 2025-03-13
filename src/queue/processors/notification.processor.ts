// src/queue/processors/notification.processor.ts
import { Process, Processor } from '@nestjs/bull';
import { Job } from 'bull';
import { Injectable, Logger, Inject, forwardRef } from '@nestjs/common';
import { NotificationService } from '../../notification/notification.service';
import { DatabaseService } from '../../database/database.service';
import { NotificationType } from 'src/notification/dto/notification-payload.dto';
import { SSEService } from 'src/notification/sse/sse.service';

@Injectable()
@Processor('notifications')
export class NotificationProcessor {
  private readonly logger = new Logger(NotificationProcessor.name);

  constructor(
    @Inject(forwardRef(() => NotificationService))
    private readonly notificationService: NotificationService,
    private readonly databaseService: DatabaseService,
    private readonly sseService: SSEService,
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

  @Process('user-message')
  async handleUserMessage(job: Job) {
    const { userId, messageId } = job.data;
    try {
      this.logger.log(
        `Processing user message ${messageId} for user ${userId}`,
      );

      // UserMessage'ı getir
      const message = await this.databaseService.prisma.userMessage.findUnique({
        where: { id: messageId },
        include: { user: true },
      });

      if (!message) {
        throw new Error(`Message with ID ${messageId} not found`);
      }

      // Email gönder - şablonlu olarak
      if (message.sendEmail && message.user && message.user.email) {
        this.logger.log(`Sending email to ${message.user.email}`);

        await this.notificationService.sendNotification({
          recipient: message.user.email,
          subject: message.subject,
          message: message.content,
          type: NotificationType.EMAIL,
          // Şablon ve içerik
          template: 'notification',
          context: {
            subject: message.subject,
            message: message.content,
          },
        });

        this.logger.log(`Email sent successfully to ${message.user.email}`);
      }

      // SMS gönder
      if (message.sendSms && message.user && message.user.phone) {
        this.logger.log(`Sending SMS to ${message.user.phone}`);

        await this.notificationService.sendNotification({
          recipient: message.user.phone,
          message: message.content,
          type: NotificationType.SMS,
        });

        this.logger.log(`SMS sent successfully to ${message.user.phone}`);
      }

      // In-app bildirim oluştur
      if (message.sendInApp) {
        this.logger.log(`Creating in-app notification for user ${userId}`);

        const notification =
          await this.databaseService.prisma.userNotification.create({
            data: {
              userId: message.userId,
              title: message.subject,
              content: message.content,
              isRead: false,
            },
          });

        this.sseService.sendNotificationToUser(userId, {
          type: 'NEW_NOTIFICATION',
          notification,
        });

        this.logger.log(`In-app notification created and sent via SSE`);

      
      }

      // Mesaj durumunu güncelle
      await this.databaseService.prisma.userMessage.update({
        where: { id: messageId },
        data: { status: 'SENT' },
      });

      this.logger.log(`Message ${messageId} processed successfully`);
    } catch (error) {
      this.logger.error(
        `Error processing user message ${messageId}: ${error.message}`,
        error.stack,
      );

      // Hata durumunda mesajı FAILED olarak işaretle
      try {
        await this.databaseService.prisma.userMessage.update({
          where: { id: messageId },
          data: { status: 'FAILED' },
        });
      } catch (updateError) {
        this.logger.error(
          `Failed to update message status: ${updateError.message}`,
        );
      }

      throw error;
    }
  }
}
