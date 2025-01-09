import { Controller, Get } from '@nestjs/common';
import { AppService } from './app.service';
import { Logger } from '@nestjs/common';

@Controller()
export class AppController {
  private readonly logger = new Logger(AppController.name);
  constructor(private readonly appService: AppService) {}

  @Get()
  getHello(): string {
    return this.appService.getHello();
  }

  @Get('test')
  async testWebhook() {
    this.logger.debug('Test endpoint called');
    console.log('Test endpoint called at:', new Date().toISOString());
    return { status: 'ok', timestamp: new Date().toISOString() };
  }
}
