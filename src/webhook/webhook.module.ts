import { Module } from '@nestjs/common';
import { WebhookController } from './webhook.controller';
import { UserModule } from '../user/user.module';
import { StripeModule } from '../payment/stripe.module';
import { NotificationModule } from 'src/notification/notification.module';
import { LoggerModule } from '@app/common';

@Module({
  imports: [
    UserModule,
    StripeModule.forRootAsync(),
    NotificationModule,
    LoggerModule,
  ],
  controllers: [WebhookController],
})
export class WebhookModule {}
