import { Module } from '@nestjs/common';
import { ProductController } from './product.controller';
import { JwtService } from '@nestjs/jwt';
import { ProductService } from './product.service';

@Module({
  providers: [ProductService, JwtService],
  controllers: [ProductController],
  exports: [ProductService],
})
export class ProductModule {}
