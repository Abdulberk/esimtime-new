import { Module } from '@nestjs/common';
import { WebhookController } from './webhook.controller';
import { UserModule } from '../user/user.module';
import { StripeModule } from '../payment/stripe.module';

@Module({
  imports: [UserModule, StripeModule.forRootAsync()],
  controllers: [WebhookController],
})
export class WebhookModule {}
