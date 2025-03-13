import { Injectable } from '@nestjs/common';
import { NotificationStrategy } from '../interfaces/notification-strategy.interface';
import { NotificationPayloadDto } from '../dto/notification-payload.dto';
import { EmailService } from '../email/email-notification.service';

@Injectable()
export class EmailNotificationStrategy implements NotificationStrategy {
  constructor(private readonly emailService: EmailService) {}

  async sendNotification(payload: NotificationPayloadDto): Promise<void> {
    await this.emailService.sendEmail(
      payload.recipient,
      payload.subject || 'Notification',
      payload.message,
      payload.template,
      payload.context,
    );
  }

  async sendPlainNotification(payload: NotificationPayloadDto): Promise<void> {
    await this.emailService.sendPlainEmail(
      payload.recipient,
      payload.subject || 'Notification',
      payload.message,
      true // HTML olarak gönder
    );
  }
  
}
