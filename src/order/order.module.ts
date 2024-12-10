import { Module } from '@nestjs/common';
import { OrderController } from './order.controller';
import { OrderService } from './order.service';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PlansModule } from 'src/plans/plans.module';
import { CustomerModule } from 'src/customer/customer.module';

@Module({
  imports: [PlansModule, CustomerModule],
  controllers: [OrderController],
  providers: [OrderService, JwtService],
  exports: [OrderService],
})
export class OrderModule {}
