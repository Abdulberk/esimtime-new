// src/scheduler/services/data-usage-monitor.service.ts
import { Injectable } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bull';
import { Queue } from 'bull';
import { Cron, CronExpression } from '@nestjs/schedule';
import { DatabaseService } from 'src/database/database.service';

@Injectable()
export class DataUsageMonitorService {
  constructor(
    @InjectQueue('data-usage') private readonly dataUsageQueue: Queue,
    private readonly databaseService: DatabaseService,
  ) {}

  @Cron(CronExpression.EVERY_5_MINUTES)
  async scheduleDataUsageChecks() {
    try {
      // Aktif planları bul
      const activePlans = await this.databaseService.prisma.plan.findMany({
        where: {
          status: 'ACTIVE',
        },
        select: {
          id: true,
          userId: true,
          mayaId: true,
        },
      });

      console.log(
        `Scheduling data usage checks for ${activePlans.length} active plans`,
      );

      // Her plan için iş kuyruğuna ekle
      for (const plan of activePlans) {
        await this.dataUsageQueue.add(
          'check-plan-usage',
          {
            planId: plan.id,
            userId: plan.userId,
            mayaId: plan.mayaId,
          },
          {
            attempts: 3, // Başarısız olursa 3 kez dene
            backoff: {
              type: 'exponential',
              delay: 5000, // İlk gecikme: 5 saniye, sonra 10, 20 şeklinde
            },
            removeOnComplete: true, // Tamamlanan işleri kaldır (temiz tutmak için)
          },
        );
      }
    } catch (error) {
      console.error('Error scheduling data usage checks:', error);
    }
  }
}
