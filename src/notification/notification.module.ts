// src/notification/notification.module.ts
import { forwardRef, Module } from '@nestjs/common';
import { NotificationService } from './notification.service';
import { EmailNotificationModule } from './email/email-notification.module';
import { PushNotificationModule } from './push/push-notification.module';
import { SmsNotificationModule } from './sms/sms-notification.module';
import { EmailNotificationStrategy } from './strategies/email-notification.strategy';
import { SmsNotificationStrategy } from './strategies/sms-notification.strategy';
import { PushNotificationStrategy } from './strategies/push-notification.strategy';
import { NotificationController } from './notification.controller';
import { JwtModule } from '@nestjs/jwt';
import { S3Module } from 'src/s3/s3.module';
import { QrcodeModule } from 'src/qrcode/qrcode.module';
import { QueueModule } from 'src/queue/queue.module';
import { SSEService } from './sse/sse.service';
import { SSEController } from './sse/sse.controller';

@Module({
  imports: [
    EmailNotificationModule,
    PushNotificationModule,
    SmsNotificationModule,
    JwtModule.register({}),
    S3Module,
    QrcodeModule,

    forwardRef(() => QueueModule),
  ],
  providers: [
    NotificationService,
    EmailNotificationStrategy,
    SmsNotificationStrategy,
    PushNotificationStrategy,
    SSEService,
  ],
  exports: [NotificationService, SSEService],
  controllers: [NotificationController, SSEController],
})
export class NotificationModule {}
