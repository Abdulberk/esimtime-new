import { Module } from '@nestjs/common';
import { CartController } from './cart.controller';
import { CartService } from './cart.service';
import { RedisModule } from '@app/common/redis/redis.module';
import { JwtModule } from '@nestjs/jwt';
import { OrderModule } from 'src/order/order.module';
import { CouponModule } from 'src/coupon/coupon.module';

@Module({
  imports: [RedisModule, JwtModule.register({}), OrderModule, CouponModule],
  controllers: [CartController],
  providers: [CartService],
  exports: [CartService],
})
export class CartModule {}
