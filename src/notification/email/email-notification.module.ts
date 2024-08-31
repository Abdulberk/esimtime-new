import { Module } from '@nestjs/common';
import { MailerModule } from '@nestjs-modules/mailer';
import { EmailService } from './email-notification.service';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { join } from 'path';
import { EmailNotificationStrategy } from '../strategies/email-notification.strategy';
import { HandlebarsAdapter } from '@nestjs-modules/mailer/dist/adapters/handlebars.adapter';

@Module({
  imports: [
    MailerModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: async (configService: ConfigService) => {
        return {
          transport: {
            host: configService.get<string>('SMTP_HOST'),
            secure: false,
            auth: {
              user: configService.get<string>('EMAIL_SENDER'),
              pass: configService.get<string>('GMAIL_APP_PASSWORD'),
            },
          },
          defaults: {
            from: configService.get<string>('EMAIL_SENDER'),
          },
          template: {
            dir: join(process.cwd(), 'templates'),
            adapter: new HandlebarsAdapter(),
            options: {
              strict: true,
            },
          },
        };
      },
    }),
  ],
  providers: [EmailService, EmailNotificationStrategy],
  exports: [EmailService, EmailNotificationStrategy],
})
export class EmailNotificationModule {}
