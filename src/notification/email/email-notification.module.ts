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
            port: configService.get<number>('SMTP_PORT'),
            auth: {
              user: configService.get<string>('AWS_SES_SMTP_USERNAME'),
              pass: configService.get<string>('AWS_SES_SMTP_PASSWORD'),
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
