import { Injectable } from '@nestjs/common';
import { NotificationStrategy } from '../interfaces/notification-strategy.interface';
import { NotificationPayloadDto } from '../dto/notification-payload.dto';
import { SmsService } from '../sms/sms-notification.service';

@Injectable()
export class SmsNotificationStrategy implements NotificationStrategy {
  constructor(private readonly smsService: SmsService) {}

  async sendNotification(payload: NotificationPayloadDto): Promise<void> {
    await this.smsService.sendSms(payload.recipient, payload.message);
  }
}
