// src/contact/contact.service.ts
import { Injectable, Logger, HttpException, HttpStatus } from '@nestjs/common';
import { DatabaseService } from 'src/database/database.service';
import { NotificationService } from '../notification/notification.service';
import { CreateContactDto } from './dto/create-contact.dto';
import { ContactStatus } from './enums/contact.enum';
import { NotificationType } from '../notification/dto/notification-payload.dto';
import { EmailTemplates } from '../notification/email/enums/templates.enum';

@Injectable()
export class ContactService {
  private readonly logger = new Logger(ContactService.name);

  constructor(
    private readonly databaseService: DatabaseService,
    private readonly notificationService: NotificationService,
  ) {}

  async create(createContactDto: CreateContactDto) {
    try {
      // Save contact to database
      const contact = await this.createContactRecord(createContactDto);

      // Send notifications
      await Promise.all([
        this.sendAdminNotification(createContactDto),
        this.sendUserConfirmation(createContactDto),
      ]);

      return {
        success: true,
        message:
          'Your message has been sent successfully. We will get back to you soon.',
      };
    } catch (error) {
      this.logger.error(
        `Failed to process contact form submission: ${error.message}`,
        error.stack,
      );
      throw new HttpException(
        'Failed to process your request. Please try again later.',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  private async createContactRecord(createContactDto: CreateContactDto) {
    try {
      return await this.databaseService.prisma.contact.create({
        data: {
          firstName: createContactDto.firstName,
          lastName: createContactDto.lastName,
          email: createContactDto.email,
          phone: createContactDto.phone,
          contactReason: createContactDto.contactReason,
          orderNumber: createContactDto.orderNumber,
          subject: createContactDto.subject,
          message: createContactDto.message,
          status: ContactStatus.PENDING,
        },
      });
    } catch (error) {
      this.logger.error(
        `Failed to create contact record: ${error.message}`,
        error.stack,
      );
      throw new HttpException(
        'Failed to save contact information',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  private async sendAdminNotification(createContactDto: CreateContactDto) {
    try {
      await this.notificationService.sendNotification({
        recipient: process.env.ADMIN_EMAIL,
        subject: `New Contact Form Submission: ${createContactDto.subject}`,
        type: NotificationType.EMAIL,
        template: EmailTemplates.CONTACT_FORM,
        context: {
          ...createContactDto,
          date: new Date().toLocaleString(),
        },
        message: 'New contact form submission received',
      });
    } catch (error) {
      this.logger.error(
        `Failed to send admin notification: ${error.message}`,
        error.stack,
      );
      // Don't throw error here to prevent blocking the whole process
      // Just log the error and continue
    }
  }

  private async sendUserConfirmation(createContactDto: CreateContactDto) {
    try {
      await this.notificationService.sendNotification({
        recipient: createContactDto.email,
        subject: 'We received your message - eSIMTime Support',
        type: NotificationType.EMAIL,
        template: EmailTemplates.CONTACT_CONFIRMATION,
        context: {
          firstName: createContactDto.firstName,
          subject: createContactDto.subject,
          supportEmail: process.env.SUPPORT_EMAIL,
          year: new Date().getFullYear(),
        },
        message: 'Contact form submission confirmation',
      });
    } catch (error) {
      this.logger.error(
        `Failed to send user confirmation: ${error.message}`,
        error.stack,
      );
    }
  }
}
