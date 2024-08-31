import { Module } from '@nestjs/common';
import { NotificationService } from './notification.service';
import { EmailNotificationModule } from './email/email-notification.module';
import { PushNotificationModule } from './push/push-notification.module';
import { SmsNotificationModule } from './sms/sms-notification.module';
import { EmailNotificationStrategy } from './strategies/email-notification.strategy';
import { SmsNotificationStrategy } from './strategies/sms-notification.strategy';
import { PushNotificationStrategy } from './strategies/push-notification.strategy';

@Module({
  imports: [
    EmailNotificationModule,
    PushNotificationModule,
    SmsNotificationModule,
  ],
  providers: [
    NotificationService,
    EmailNotificationStrategy,
    SmsNotificationStrategy,
    PushNotificationStrategy,
  ],
  exports: [NotificationService],
})
export class NotificationModule {}
