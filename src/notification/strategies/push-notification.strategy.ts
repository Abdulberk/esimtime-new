import { Injectable } from '@nestjs/common';
import { NotificationStrategy } from '../interfaces/notification-strategy.interface';
import { NotificationPayloadDto } from '../dto/notification-payload.dto';
import { PushNotificationService } from '../push/push-notification.service';

@Injectable()
export class PushNotificationStrategy implements NotificationStrategy {
  constructor(private readonly pushService: PushNotificationService) {}

  async sendNotification(payload: NotificationPayloadDto): Promise<void> {
    await this.pushService.sendNotification(payload);
  }
}
