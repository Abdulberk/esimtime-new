import { Injectable } from '@nestjs/common';
import {
  NotificationPayloadDto,
  NotificationType,
} from './dto/notification-payload.dto';
import { EmailNotificationStrategy } from './strategies/email-notification.strategy';
import { SmsNotificationStrategy } from './strategies/sms-notification.strategy';
import { PushNotificationStrategy } from './strategies/push-notification.strategy';
import { NotificationStrategy } from './interfaces/notification-strategy.interface';
import { DatabaseService } from 'src/database/database.service';
import { EmailTemplates } from './email/enums/templates.enum';
import { SendActivationDetailsDto } from './dto/send-activation-details.dto';

@Injectable()
export class NotificationService {
  private strategies: Map<string, NotificationStrategy>;

  constructor(
    private readonly emailNotificationStrategy: EmailNotificationStrategy,
    private readonly smsNotificationStrategy: SmsNotificationStrategy,
    private readonly pushNotificationStrategy: PushNotificationStrategy,
    private readonly databaseService: DatabaseService,
  ) {
    this.strategies = new Map();
    this.strategies.set('EMAIL', this.emailNotificationStrategy);
    this.strategies.set('SMS', this.smsNotificationStrategy);
    this.strategies.set('PUSH', this.pushNotificationStrategy);
  }

  async notifyUserForPlanThreshold(
    userId: number,
    usagePercent: number,
  ): Promise<void> {
    try {
      // Kullanıcıyı bul
      const user = await this.databaseService.prisma.user.findUnique({
        where: { id: userId },
        include: { communicationSettings: true },
      });

      if (!user) {
        throw new Error(`User not found: ${userId}`);
      }

      const settings = user.communicationSettings;

      // Kullanıcı bildirim almak istiyor mu kontrol et
      if (!settings?.dataUsageAlerts) {
        return;
      }

      const htmlMessage = `
      <html>
      <body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
        <div style="max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #eee; border-radius: 5px;">
          <h2 style="color: #0066cc;">Data Usage Alert</h2>
          <p>Dear ${user.name || 'Customer'},</p>
          <p>Your data usage has reached <strong>${usagePercent}%</strong> of your plan limit.</p>
          <div style="background-color: #f8f8f8; padding: 15px; margin: 15px 0; border-radius: 4px;">
            <p>Current Usage: <span style="color: ${usagePercent > 90 ? '#ff3b30' : '#007aff'}; font-weight: bold;">${usagePercent}%</span></p>
            <div style="background-color: #e0e0e0; height: 20px; border-radius: 10px; overflow: hidden;">
              <div style="background-color: ${usagePercent > 90 ? '#ff3b30' : '#007aff'}; width: ${Math.min(usagePercent, 100)}%; height: 100%;"></div>
            </div>
          </div>
          <p>You can check your detailed usage in your account dashboard.</p>
          <p>Best regards,<br>eSIMtime</p>
        </div>
      </body>
      </html>
    `;

      // Bildirim gönder
      await this.sendNotifications(userId, htmlMessage);
    } catch (error) {
      console.error('Error in notifyUserForPlanThreshold:', error);
      throw error;
    }
  }

  private async sendNotifications(userId: number, message: string) {
    const [settings, user] = await Promise.all([
      this.databaseService.prisma.communicationSettings.findUnique({
        where: { userId },
      }),
      this.databaseService.prisma.user.findUnique({
        where: { id: userId },
        select: { email: true, phone: true },
      }),
    ]);

    if (!user) {
      throw new Error('User not found');
    }

    if (settings?.emailNotifications && user.email) {
      await this.sendNotification({
        recipient: user.email,
        message,
        type: NotificationType.EMAIL,
      });
    }

    if (settings?.smsNotifications && user.phone) {
      await this.sendNotification({
        recipient: user.phone,
        message,
        type: NotificationType.SMS,
      });
    }
  }

  async sendNotification(payload: NotificationPayloadDto): Promise<void> {
    const strategy = this.strategies.get(payload.type);
    if (!strategy) {
      throw new Error('Invalid notification type');
    }
    await strategy.sendNotification(payload);
  }

  async sendActivationDetails(dto: SendActivationDetailsDto): Promise<void> {
    const templateData = {
      activationCode: dto.activationCode,
      smdpAddress: dto.smdpAddress,
      androidGuideUrl: `${process.env.FRONTEND_URL}/user-manuals/en/android/installation-guide-android-en.pdf`,
      iosGuideUrl: `${process.env.FRONTEND_URL}/user-manuals/en/ios/installation-guide-ios-en.pdf`,
      supportUrl: `${process.env.FRONTEND_URL}/support`,
      year: new Date().getFullYear(),
    };

    await this.sendNotification({
      recipient: dto.email,
      subject: 'Your eSIM Activation Details',
      type: NotificationType.EMAIL,
      template: EmailTemplates.ACTIVATION_DETAILS,
      context: templateData,
      message: 'Your eSIM activation details',
    });
  }

  async sendTestNotification(
    userId: number,
  ): Promise<{ success: boolean; message: string }> {
    try {
      const user = await this.databaseService.prisma.user.findUnique({
        where: { id: userId },
        include: { communicationSettings: true },
      });

      if (!user) {
        throw new Error(`User not found: ${userId}`);
      }

      const htmlMessage = `
      <html>
      <body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
        <div style="max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #eee; border-radius: 5px;">
          <h2 style="color: #0066cc;">Test Notification</h2>
          <p>Hello ${user.name || 'Customer'},</p>
          <p>This is a <strong>test notification</strong> from your eSIM service provider.</p>
          <div style="background-color: #f8f8f8; padding: 15px; margin: 15px 0; border-radius: 4px;">
            <p>Your notification settings are working correctly!</p>
            <p>Email notifications: <strong>${user.communicationSettings?.emailNotifications ? 'Enabled' : 'Disabled'}</strong></p>
            <p>SMS notifications: <strong>${user.communicationSettings?.smsNotifications ? 'Enabled' : 'Disabled'}</strong></p>
          </div>
          <p>Thank you for testing the notification system.</p>
          <p>Best regards,<br>Your eSIM Service Team</p>
        </div>
      </body>
      </html>
    `;

      await this.sendNotifications(userId, htmlMessage);

      return {
        success: true,
        message: `Test notification sent successfully to ${user.email}${user.communicationSettings?.smsNotifications && user.phone ? ' and ' + user.phone : ''}`,
      };
    } catch (error) {
      console.error('Error in sendTestNotification:', error);
      return {
        success: false,
        message: `Failed to send test notification: ${error.message}`,
      };
    }
  }

  /**
   * Template kullanmadan e-posta bildirimi gönderir
   */
  async sendPlainNotification(payload: NotificationPayloadDto): Promise<void> {
    const strategy = this.strategies.get(payload.type);
    if (!strategy) {
      throw new Error('Invalid notification type');
    }

    if (payload.type === NotificationType.EMAIL) {
      // Email stratejisi için özel yöntem kullan
      await (strategy as EmailNotificationStrategy).sendPlainNotification(
        payload,
      );
    } else {
      // Diğer bildirim türleri için normal metodu kullan
      await strategy.sendNotification(payload);
    }
  }
}
