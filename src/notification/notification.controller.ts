// src/notification/notification.controller.ts
import { Controller, Post, Body, UseGuards, Logger } from '@nestjs/common';
import { NotificationService } from './notification.service';
import { SendActivationDetailsDto } from './dto/send-activation-details.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { DatabaseService } from 'src/database/database.service';
import { QRCodeService } from 'src/qrcode/qrcode.service';
import { S3Service } from 'src/s3/s3.service';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { EmailTemplates } from './email/enums/templates.enum';
import { NotificationType } from './dto/notification-payload.dto';

@Controller('notification')
export class NotificationController {
  private readonly logger = new Logger(NotificationController.name);

  constructor(
    private readonly notificationService: NotificationService,
    private readonly databaseService: DatabaseService,
    private readonly qrCodeService: QRCodeService,
    private readonly s3Service: S3Service,
    private readonly configService: ConfigService,
  ) {}

  private async uploadQRCodeToS3(
    qrCodeDataURL: string,
    key: string,
  ): Promise<string> {
    const base64Data = qrCodeDataURL.replace(/^data:image\/png;base64,/, '');
    const buffer = Buffer.from(base64Data, 'base64');

    const uploadUrl = await this.s3Service.getPresignedUploadUrl(
      key,
      'image/png',
    );
    await axios.put(uploadUrl, buffer, {
      headers: {
        'Content-Type': 'image/png',
      },
    });

    return this.getCloudFrontUrl(key);
  }

  private getCloudFrontUrl(key: string): string {
    const cloudFrontDomain =
      this.configService.get<string>('CLOUDFRONT_DOMAIN');
    return `${cloudFrontDomain}/${key}`;
  }

  @Post('activation-details')
  @UseGuards(JwtAuthGuard)
  async sendActivationDetails(
    @Body() dto: SendActivationDetailsDto,
    @CurrentUser() userId: number,
  ) {
    try {
      const user = await this.databaseService.prisma.user.findUnique({
        where: { id: userId },
        select: { email: true },
      });

      if (!user || !user.email) {
        throw new Error('User email not found');
      }

    
      const qrCodeDataURL = await this.qrCodeService.generateQRCode(
        dto.activationCode,
      );

 
      const s3QrCodeUrl = await this.uploadQRCodeToS3(
        qrCodeDataURL,
        `qrcodes/${userId}/activation-qr-${Date.now()}.png`,
      );

      await this.notificationService.sendNotification({
        recipient: user.email,
        message: 'Your eSIM activation details are ready.',
        subject: 'eSIM Activation Details',
        type: NotificationType.EMAIL,
        context: {
          qrCodeUrl: s3QrCodeUrl,
          activationCode: dto.activationCode,
          smdpAddress: dto.smdpAddress,
          androidGuideUrl: `${process.env.FRONTEND_URL}/user-manuals/en/android/installation-guide-android-en.pdf`,
          iosGuideUrl: `${process.env.FRONTEND_URL}/user-manuals/en/ios/installation-guide-ios-en.pdf`,
          supportUrl: `${process.env.FRONTEND_URL}/support`,
          year: new Date().getFullYear(),
        },
        template: EmailTemplates.ACTIVATION_DETAILS,
      });

      return { message: 'Activation details sent successfully' };
    } catch (error) {
      this.logger.error('Failed to send activation details:', error);
      throw error;
    }
  }
}
