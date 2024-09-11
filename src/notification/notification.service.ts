import { Injectable } from '@nestjs/common';
import {
  NotificationPayloadDto,
  NotificationType,
} from './dto/notification-payload.dto';
import { EmailNotificationStrategy } from './strategies/email-notification.strategy';
import { SmsNotificationStrategy } from './strategies/sms-notification.strategy';
import { PushNotificationStrategy } from './strategies/push-notification.strategy';
import { NotificationStrategy } from './interfaces/notification-strategy.interface';
import { DatabaseService } from 'src/database/database.service';

@Injectable()
export class NotificationService {
  private strategies: Map<string, NotificationStrategy>;

  constructor(
    private readonly emailNotificationStrategy: EmailNotificationStrategy,
    private readonly smsNotificationStrategy: SmsNotificationStrategy,
    private readonly pushNotificationStrategy: PushNotificationStrategy,
    private readonly databaseService: DatabaseService,
  ) {
    this.strategies = new Map();
    this.strategies.set('EMAIL', this.emailNotificationStrategy);
    this.strategies.set('SMS', this.smsNotificationStrategy);
    this.strategies.set('PUSH', this.pushNotificationStrategy);
  }

  async notifyUserForPlanThreshold(
    userId: number,
    dataBytesUsedPercent: number,
  ): Promise<void> {
    const settings =
      await this.databaseService.client.communicationSettings.findUnique({
        where: { userId },
      });

    if (!settings) {
      throw new Error('User communication settings not found');
    }

    if (settings.notifyOn70Percent && dataBytesUsedPercent >= 70) {
      await this.sendNotifications(userId, 'Plan kotanız %70 kaldı!');
    }
    if (settings.notifyOn50Percent && dataBytesUsedPercent >= 50) {
      await this.sendNotifications(userId, 'Plan kotanız %50 kaldı!');
    }
    if (settings.notifyOn25Percent && dataBytesUsedPercent >= 25) {
      await this.sendNotifications(userId, 'Plan kotanız %25 kaldı!');
    }
  }

  private async sendNotifications(userId: number, message: string) {

    const [settings, user] = await Promise.all([
      this.databaseService.client.communicationSettings.findUnique({
        where: { userId },
      }),
      this.databaseService.client.user.findUnique({
        where: { id: userId },
        select: { email: true, phone: true }, 
      }),
    ]);
  
    if (!user) {
      throw new Error('User not found');
    }

    if (settings?.notifyViaEmail && user.email) {
      await this.sendNotification({
        recipient: user.email, 
        message,
        type: NotificationType.EMAIL,
      });
    }
  
    if (settings?.notifyViaSms && user.phone) {
      await this.sendNotification({
        recipient: user.phone, 
        message,
        type: NotificationType.SMS,
      });
    }
  }

  async sendNotification(payload: NotificationPayloadDto): Promise<void> {
    const strategy = this.strategies.get(payload.type);
    if (!strategy) {
      throw new Error('Invalid notification type');
    }
    await strategy.sendNotification(payload);
  }
}
