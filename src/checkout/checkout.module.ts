// src/checkout/checkout.module.ts
import { Module } from '@nestjs/common';
import { CheckoutService } from './checkout.service';
import { CheckoutController } from './checkout.controller';
import { RedisModule } from '@app/common/redis/redis.module';
import { OrderModule } from '../order/order.module';
import { CartModule } from '../cart/cart.module';
import { NotificationModule } from '../notification/notification.module';
import { JwtModule } from '@nestjs/jwt';
import { ThrottlerModule } from '@nestjs/throttler';
import { StripeModule } from 'src/payment/stripe.module';


@Module({
  imports: [
    ThrottlerModule,
    RedisModule,
    OrderModule,
    CartModule,
    NotificationModule,
    JwtModule.register({}),
    StripeModule.forRootAsync(),
  ],
  providers: [CheckoutService],
  controllers: [CheckoutController],
  exports: [CheckoutService],
})
export class CheckoutModule {}
