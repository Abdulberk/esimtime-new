import { Module } from '@nestjs/common';
import { PlansService } from './plans.service';
import { PlansController } from './plans.controller';
import { DatabaseService } from 'src/database/database.service';
import { JwtService } from '@nestjs/jwt';
import { SchedulerService } from 'src/scheduler/scheduler.service';
import { NotificationModule } from 'src/notification/notification.module';
import { QrcodeModule } from 'src/qrcode/qrcode.module';

@Module({
  imports: [NotificationModule, QrcodeModule],
  providers: [PlansService, DatabaseService, JwtService, SchedulerService],
  controllers: [PlansController],
  exports: [PlansService],
})
export class PlansModule {}
