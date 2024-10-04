import { Module } from '@nestjs/common';
import { ProductController } from './product.controller';
import { JwtService } from '@nestjs/jwt';
import { ProductService } from './product.service';
import { RedisModule } from '@app/common/redis/redis.module';
import { S3Module } from 'src/s3/s3.module';

@Module({
  imports: [RedisModule, S3Module],
  providers: [ProductService, JwtService],
  controllers: [ProductController],
  exports: [ProductService],
})
export class ProductModule {}
