import { BadRequestException, Injectable } from '@nestjs/common';
import { NotificationService } from 'src/notification/notification.service';
import * as speakeasy from 'speakeasy';
import {
  NotificationPayloadDto,
  NotificationType,
} from 'src/notification/dto/notification-payload.dto';
import { RedisService } from '@app/common/redis/redis.service';

@Injectable()
export class OtpService {
  constructor(
    private readonly notificationService: NotificationService,
    private readonly redisService: RedisService,
  ) {}

  generateOtp(secret: string): string {
    return speakeasy.totp({
      secret: secret,
      encoding: 'base32',
      step: 300,
    });
  }

  verifyOtp(secret: string, token: string): boolean {
    return speakeasy.totp.verify({
      secret: secret,
      encoding: 'base32',
      token: token,
      window: 5,
    });
  }


  async sendOtp(phone: string, telegramUserId: number) {
    const secret = speakeasy.generateSecret({ length: 20 });
    const otp = this.generateOtp(secret.base32);

    try {
      await this.redisService.storeOtp(phone, otp);
      await this.redisService.set(
        'otp',
        `user:${telegramUserId}:phone`,
        phone,
      );

      const payload: NotificationPayloadDto = {
        recipient: phone,
        message: `Your ESIMtime OTP is ${otp}`,
        type: NotificationType.SMS,
      };
      await this.notificationService.sendNotification(payload);
    } catch (error) {
      throw new BadRequestException('OTP gönderilemedi.');
    }
  }

  async verifyOtpByPhone(phone: string, inputOtp: string): Promise<boolean> {
    const storedOtp = await this.redisService.getOtp(phone);
    console.log(storedOtp, inputOtp);
    if (!storedOtp || storedOtp !== inputOtp) {
      return false;
    }

    await this.redisService.deleteOtp(phone);
    return true;
  }
}
