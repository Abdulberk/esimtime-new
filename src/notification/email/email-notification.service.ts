import { Injectable } from '@nestjs/common';
import { MailerService } from '@nestjs-modules/mailer';
import { join } from 'path';
import { existsSync } from 'fs';

@Injectable()
export class EmailService {
  constructor(private readonly mailService: MailerService) {}

  async sendEmail(
    to: any,
    subject: string,
    content: string,
    template?: string, // Opsiyonel yapın
    context?: Record<string, any>, // Opsiyonel yapın
  ): Promise<void> {
    try {
      // "to" parametresi nesne ise email adresini çıkar
      let recipientEmail: string;

      if (typeof to === 'string') {
        recipientEmail = to;
      } else if (to && typeof to === 'object' && to.email) {
        recipientEmail = to.email;
      } else {
        throw new Error('Invalid recipient format: Email is required');
      }

      // E-posta gönderimi için ayarlar
      const mailOptions: any = {
        to: recipientEmail,
        subject: subject,
      };

      // Template varsa template kullan, yoksa HTML veya düz metin içeriği kullan
      if (template) {
        const templatePath = join(
          process.cwd(),
          'templates',
          `${template}.hbs`,
        );
        if (existsSync(templatePath)) {
          console.log('Template Path Exists:', true);
          mailOptions.template = template;
          mailOptions.context = context || {};
        } else {
          console.log(`Template not found: ${templatePath}`);
          // Template bulunamadığında, içeriği HTML olarak gönder
          mailOptions.html = content;
        }
      } else {
        // HTML içeriği olup olmadığını kontrol et (basit bir kontrol)
        if (content.includes('<html>') || content.includes('<body>')) {
          mailOptions.html = content;
        } else {
          mailOptions.text = content;
        }
      }

      await this.mailService.sendMail(mailOptions);
      console.log(`Email sent successfully to ${recipientEmail}`);
    } catch (error) {
      console.error('Error sending email:', error);
      throw error;
    }
  }

  /**
   * Template kullanmadan düz metin veya HTML e-posta gönderir
   */
  async sendPlainEmail(
    to: string | { email: string },
    subject: string,
    content: string,
    isHtml: boolean = true,
  ): Promise<void> {
    try {
      // Email alıcısını normalize et
      let recipientEmail: string;
      if (typeof to === 'string') {
        recipientEmail = to;
      } else if (to && typeof to === 'object' && to.email) {
        recipientEmail = to.email;
      } else {
        throw new Error('Invalid recipient format: Email is required');
      }

      // Düz metin veya HTML içerik olarak gönder
      const mailOptions: any = {
        to: recipientEmail,
        subject: subject,
      };

      // İçerik türünü ayarla
      if (isHtml) {
        mailOptions.html = content;
      } else {
        mailOptions.text = content;
      }

      console.log(`Sending plain email to ${recipientEmail}`);
      await this.mailService.sendMail(mailOptions);
      console.log(`Plain email sent successfully to ${recipientEmail}`);
    } catch (error) {
      console.error('Error sending plain email:', error);
      throw error;
    }
  }
}
