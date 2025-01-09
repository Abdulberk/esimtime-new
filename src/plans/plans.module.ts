import { Module } from '@nestjs/common';
import { PlansService } from './plans.service';
import { PlansController } from './plans.controller';
import { DatabaseService } from 'src/database/database.service';
import { JwtService } from '@nestjs/jwt';
import { SchedulerService } from 'src/scheduler/scheduler.service';
import { NotificationModule } from 'src/notification/notification.module';
import { QrcodeModule } from 'src/qrcode/qrcode.module';
import { S3Module } from 'src/s3/s3.module';
import { InvoiceModule } from 'src/invoice/invoice.module';
import { StripeModule } from 'src/payment/stripe.module';

@Module({
  imports: [
    NotificationModule,
    QrcodeModule,
    S3Module,
    InvoiceModule,
    StripeModule.forRootAsync(),
  ],
  providers: [PlansService, DatabaseService, JwtService, SchedulerService],
  controllers: [PlansController],
  exports: [PlansService],
})
export class PlansModule {}
