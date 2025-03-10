// src/scheduler/scheduler.controller.ts
import { Controller, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RoleGuard } from '../auth/guards/role.guard';
import { Roles } from '../auth/decorators/role.decorator';
import { DataUsageMonitorService } from './tasks/data-usage-monitor.service';

@Controller('scheduler')
export class SchedulerController {
  constructor(
    private readonly dataUsageMonitorService: DataUsageMonitorService,
  ) {}

  @Post('trigger/data-usage-check')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles('ADMIN')
  async triggerDataUsageCheck() {
    await this.dataUsageMonitorService.checkDataUsageThresholds();
    return { success: true, message: 'Data usage check triggered manually' };
  }
}
