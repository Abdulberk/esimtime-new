import { Module } from '@nestjs/common';
import { CartController } from './cart.controller';
import { CartService } from './cart.service';
import { RedisModule } from '@app/common/redis/redis.module';
import { JwtModule } from '@nestjs/jwt';
import { OrderModule } from 'src/order/order.module';

@Module({
  imports: [RedisModule, JwtModule.register({}), OrderModule],
  controllers: [CartController],
  providers: [CartService],
  exports: [CartService],
})
export class CartModule {}
