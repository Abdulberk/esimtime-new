import { Injectable } from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { Logger } from '@nestjs/common';
import { CronJob } from 'cron';

@Injectable()
export class SchedulerService {
  private readonly logger = new Logger(SchedulerService.name);

  constructor(private schedulerRegistry: SchedulerRegistry) {}

  addCronJob(name: string, date: Date, callback: () => void) {
    const existingJob = this.getCronJob(name);
    if (existingJob) {
      this.deleteCronJob(name);
    }

    const job = new CronJob(date, () => {
      this.logger.log(`Executing cron job: ${name}`);
      callback();
      this.schedulerRegistry.deleteCronJob(name);
      this.logger.log(`Cron job ${name} deleted`);
    });

    this.schedulerRegistry.addCronJob(name, job);
    job.start();
    this.logger.log(`Cron job ${name} added and started`);
  }

  deleteCronJob(name: string) {
    try {
      this.schedulerRegistry.deleteCronJob(name);
      this.logger.log(`Cron job ${name} deleted`);
    } catch (error) {
      this.logger.error(
        `Error deleting cron job: ${name}. Error: ${error.message}`,
      );
    }
  }

  addHourlySyncJob(name: string, callback: () => void) {
    const job = new CronJob('0 * * * *', () => {
      this.logger.log(`Executing hourly sync job: ${name}`);
      callback();
    });

    this.schedulerRegistry.addCronJob(name, job);
    job.start();
    this.logger.log(`Hourly sync job ${name} added and started`);
  }

  getCronJobs() {
    const jobs = this.schedulerRegistry.getCronJobs();
    jobs.forEach((value, key) => {
      this.logger.log(`Cron job: ${key} -> ${value.running}`);
    });
  }

  getCronJob(name: string): CronJob | undefined {
    try {
      const job = this.schedulerRegistry.getCronJob(name);
      this.logger.log(`Found cron job: ${name} -> Running: ${job.running}`);
      return job;
    } catch (error) {
      this.logger.error(`Cron job not found: ${name}. Error: ${error.message}`);
      return undefined;
    }
  }
}
