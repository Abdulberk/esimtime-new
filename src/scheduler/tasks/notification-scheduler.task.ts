import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { DatabaseService } from 'src/database/database.service';
import { NotificationService } from 'src/notification/notification.service';

@Injectable()
export class UserNotificationScheduler {
  private readonly logger = new Logger(UserNotificationScheduler.name);

  constructor(
    private readonly databaseService: DatabaseService,
    private readonly notificationService: NotificationService,
  ) {}

  @Cron(CronExpression.EVERY_HOUR)
  async handleUserPlanNotifications() {
    this.logger.log('Starting hourly user plan notifications check...');

    const usersWithPlans = await this.databaseService.client.user.findMany({
      include: {
        plans: true,
      },
    });

    for (const user of usersWithPlans) {
      for (const plan of user.plans) {
        const dataBytesUsedPercent = plan.dataBytesUsedPercent;

        if (
          dataBytesUsedPercent !== null &&
          dataBytesUsedPercent !== undefined
        ) {
          await this.notificationService.notifyUserForPlanThreshold(
            user.id,
            dataBytesUsedPercent,
          );
        }
      }
    }

    this.logger.log('Completed hourly user plan notifications check.');
  }
}
