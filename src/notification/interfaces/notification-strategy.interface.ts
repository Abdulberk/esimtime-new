import { NotificationPayloadDto } from '../dto/notification-payload.dto';

export interface NotificationStrategy {
  sendNotification(payload: NotificationPayloadDto): Promise<void>;
}
