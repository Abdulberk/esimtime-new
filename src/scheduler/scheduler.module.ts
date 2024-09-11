import { Module } from '@nestjs/common';
import { SchedulerService } from './scheduler.service';
import { ScheduleModule } from '@nestjs/schedule';
import { UserNotificationScheduler } from './tasks/notification-scheduler.task';
import { NotificationModule } from 'src/notification/notification.module';
import { DatabaseModule } from 'src/database/database.module';

@Module({
  imports: [ScheduleModule.forRoot(), NotificationModule, DatabaseModule],
  providers: [SchedulerService, UserNotificationScheduler],
  exports: [SchedulerService],
})
export class SchedulerModule {}
