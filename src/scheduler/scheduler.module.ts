import { Module } from '@nestjs/common';
import { SchedulerService } from './scheduler.service';
import { ScheduleModule } from '@nestjs/schedule';
import { UserNotificationScheduler } from './tasks/notification-scheduler.task';
import { NotificationModule } from 'src/notification/notification.module';
import { DatabaseModule } from 'src/database/database.module';
import { QueueModule } from 'src/queue/queue.module';
import { DataUsageMonitorService } from './tasks/data-usage-monitor.service';
import { SchedulerController } from './scheduler.controller';
import { JwtModule } from '@nestjs/jwt';

@Module({
  imports: [
    ScheduleModule.forRoot(),
    NotificationModule,
    DatabaseModule,
    QueueModule,
    JwtModule.register({}),
  ],
  providers: [
    SchedulerService,
    UserNotificationScheduler,
    DataUsageMonitorService,
  ],
  controllers: [SchedulerController],
  exports: [SchedulerService],
})
export class SchedulerModule {}
