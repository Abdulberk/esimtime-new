import { Injectable } from '@nestjs/common';
import { MailerService } from '@nestjs-modules/mailer';
import { join } from 'path';
import { existsSync } from 'fs';

@Injectable()
export class EmailService {
  constructor(private readonly mailService: MailerService) {}
  async sendEmail(
    to: string,
    subject: string,
    template: string,
    context: Record<string, any>,
  ): Promise<void> {
    const templatePath = join(process.cwd(), 'templates', 'verify-email.hbs');
    console.log('Template Path Exists:', existsSync(templatePath));
    console.log(context.name);
    console.log(context.resetUrl);

    await this.mailService.sendMail({
      to: to,
      subject: subject,
      template: `${template}`,
      context: context,
    });
  }
}
