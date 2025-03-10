import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { ConfigModule, LoggerModule } from '@app/common';

import { AuthModule } from './auth/auth.module';
import { UserModule } from './user/user.module';
import { DatabaseModule } from './database/database.module';
import { PlansModule } from './plans/plans.module';
import { WebhookModule } from './webhook/webhook.module';
import { StripeModule } from './payment/stripe.module';
import { ProductModule } from './product/product.module';
import { SchedulerModule } from './scheduler/scheduler.module';
import { EsimModule } from './esim/esim.module';
import { AccessModule } from '@app/common/access-control/access.module';
import { CustomerModule } from './customer/customer.module';
import { TicketModule } from './ticket/ticket.module';
import { RedisModule } from '@app/common/redis/redis.module';
import { NotificationModule } from './notification/notification.module';
import { TelegramModule } from './telegram/telegram.module';
import { OtpModule } from './otp/otp.module';
import { QrcodeModule } from './qrcode/qrcode.module';
import { StatisticsModule } from './statistics/statistics.module';
import { S3Module } from './s3/s3.module';
import { OrderModule } from './order/order.module';
import { InvoiceModule } from './invoice/invoice.module';
import { CartModule } from './cart/cart.module';
import { CheckoutModule } from './checkout/checkout.module';
import { PolicyModule } from './policy/policy.module';
import { CryptoPaymentModule } from './payment/crypto/crypto.module';
import { ContactModule } from './contact/contact.module';
import { CouponModule } from './coupon/coupon.module';
import { QueueModule } from './queue/queue.module';

@Module({
  imports: [
    ConfigModule,
    LoggerModule,
    AuthModule,
    UserModule,
    DatabaseModule,
    PlansModule,
    WebhookModule,
    StripeModule.forRootAsync(),
    ProductModule,
    SchedulerModule,
    EsimModule,
    AccessModule,
    CustomerModule,
    TicketModule,
    NotificationModule,
    TelegramModule,
    OtpModule,
    RedisModule,
    QrcodeModule,
    StatisticsModule,
    S3Module,
    OrderModule,
    InvoiceModule,
    CartModule,
    CheckoutModule,
    PolicyModule,
    CryptoPaymentModule,
    ContactModule,
    CouponModule,
    QueueModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
