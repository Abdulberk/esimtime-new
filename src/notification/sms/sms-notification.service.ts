import { Injectable } from '@nestjs/common';
import { TwilioService } from 'nestjs-twilio';
import { ConfigService } from '@nestjs/config';
@Injectable()
export class SmsService {
  constructor(
    private readonly twilioService: TwilioService,
    private readonly configService: ConfigService,
  ) {}

  async sendSms(to: string, message: string): Promise<void> {
    const from = this.configService.get<string>('TWILIO_PHONE_NUMBER');
    await this.twilioService.client.messages.create({
      body: message,
      to,
      from,
    });
  }
}
