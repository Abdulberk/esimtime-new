import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PushNotificationService } from './push-notification.service';
import { snsProvider } from './providers/sns.provider';

@Module({
  imports: [ConfigModule],
  providers: [PushNotificationService, snsProvider],
  exports: [PushNotificationService],
})
export class PushNotificationModule {}
