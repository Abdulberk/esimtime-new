// src/webhook/webhook.module.ts
import { Module } from '@nestjs/common';
import { WebhookController } from './webhook.controller';
import { CoinbaseWebhookController } from './coinbase/coinbase.controller';
import { UserModule } from '../user/user.module';
import { StripeModule } from '../payment/stripe.module';
import { CoinbaseModule } from '../payment/coinbase/coinbase.module';
import { NotificationModule } from '../notification/notification.module';
import { LoggerModule } from '@app/common';

@Module({
  imports: [
    UserModule,
    StripeModule.forRootAsync(),
    CoinbaseModule.forRootAsync(),
    NotificationModule,
    LoggerModule,
  ],
  controllers: [WebhookController, CoinbaseWebhookController],
})
export class WebhookModule {}
