import { Module } from '@nestjs/common';
import { ProductController } from './product.controller';
import { JwtService } from '@nestjs/jwt';
import { ProductService } from './product.service';
import { RedisModule } from '@app/common/redis/redis.module';

@Module({
  imports: [RedisModule],
  providers: [ProductService, JwtService],
  controllers: [ProductController],
  exports: [ProductService],
})
export class ProductModule {}
