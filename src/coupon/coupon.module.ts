import { Module } from '@nestjs/common';
import { CouponService } from './coupon.service';
import { CouponController } from './coupon.controller';
import { JwtService } from '@nestjs/jwt';

@Module({
  providers: [CouponService, JwtService],
  controllers: [CouponController],
  exports: [CouponService],
})
export class CouponModule {}
