import { Injectable } from '@nestjs/common';
import { NotificationPayloadDto } from './dto/notification-payload.dto';
import { EmailNotificationStrategy } from './strategies/email-notification.strategy';
import { SmsNotificationStrategy } from './strategies/sms-notification.strategy';
import { PushNotificationStrategy } from './strategies/push-notification.strategy';
import { NotificationStrategy } from './interfaces/notification-strategy.interface';

@Injectable()
export class NotificationService {
  private strategies: Map<string, NotificationStrategy>;

  constructor(
    private readonly emailNotificationStrategy: EmailNotificationStrategy,
    private readonly smsNotificationStrategy: SmsNotificationStrategy,
    private readonly pushNotificationStrategy: PushNotificationStrategy,
  ) {
    this.strategies = new Map();
    this.strategies.set('EMAIL', this.emailNotificationStrategy);
    this.strategies.set('SMS', this.smsNotificationStrategy);
    this.strategies.set('PUSH', this.pushNotificationStrategy);
  }

  async sendNotification(payload: NotificationPayloadDto): Promise<void> {
    const strategy = this.strategies.get(payload.type);
    if (!strategy) {
      throw new Error('Invalid notification type');
    }
    await strategy.sendNotification(payload);
  }
}
