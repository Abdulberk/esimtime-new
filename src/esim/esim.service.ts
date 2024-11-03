import {
  Injectable,
  HttpException,
  HttpStatus,
  BadRequestException,
  InternalServerErrorException,
  UnauthorizedException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import axios from 'axios';
import { ConfigService } from '@nestjs/config';
import { CreateEsimDto } from './dto/create-esim.dto';
import { SendSMSDto } from './dto/send-sms.dto';
import { DatabaseService } from 'src/database/database.service';
import { Esim } from '@prisma/client';
import { PrismaClientKnownRequestError } from '@prisma/client/runtime/library';

@Injectable()
export class EsimService {
  private readonly logger = new Logger(EsimService.name);
  constructor(
    private configService: ConfigService,
    private databaseService: DatabaseService,
  ) {}

  getInstallationInfo(): string {
    const installationInfo = `
    *Installation Information:*

    *📷 QR Code Installation*

    • *Scan the QR code* with the Camera app\\.
    • *Follow the prompts* on the screen to add a new Data Plan\\.

    *🍏 Apple iOS Devices*

    • Once complete, go to *Settings \\> Cellular*\\.
    • Select the new eSIM plan under *Cellular Data Plans*, and set *Data Roaming to ON*\\.

    *🤖 Android Devices*

    • Once complete, go to *Settings \\> Network and Internet*\\.
    • *Turn on Data Roaming*\\.
    • Set the *eSIM as the Mobile Data SIM*\\.

    *💡 Tips & Reminders*

    • Set the *eSIM plan* as your cellular data plan when you arrive at your destination\\. Find this in *Settings \\> Cellular Data \\> Cellular Data*\\.
    • *Turn off Data Roaming* on your main SIM card to avoid any unexpected charges\\.
    • Disable *iCloud Sync, Google Photos*, or any apps that use background data, to conserve your data\\.
    `;

    return installationInfo;
  }

  async createEsim(createEsimDto: CreateEsimDto) {
    try {
      const response = await axios.post(
        'https://api.maya.net/connectivity/v1/esim',
        createEsimDto,
        {
          headers: {
            Authorization: this.configService.get<string>('MAYA_AUTH_TOKEN'),
            'Content-Type': 'application/json',
          },
        },
      );

      if (response.status !== HttpStatus.CREATED) {
        throw new HttpException(
          `eSIM creation failed: ${response.data.message}`,
          HttpStatus.BAD_REQUEST,
        );
      }

      return response.data;
    } catch (error) {
      if (error.response && error.response.status === HttpStatus.BAD_REQUEST) {
        throw new BadRequestException(
          `eSIM creation failed: ${error.response.data.message}`,
        );
      }

      throw new InternalServerErrorException(
        `eSIM creation failed: ${error.message}`,
      );
    }
  }

  async sendSMS(sendSmsDto: SendSMSDto) {
    const { iccid, senderMsisdn, message } = sendSmsDto;
    try {
      const response = await axios.post(
        'https://api.maya.net/connectivity/v1/sms',
        {
          iccid,
          sender_msisdn: senderMsisdn,
          message,
        },
        {
          headers: {
            Authorization: this.configService.get<string>('MAYA_AUTH_TOKEN'),
            'Content-Type': 'application/json',
          },
        },
      );

      return response.data;
    } catch (error) {
      if (error.response) {
        const status = error.response.status;
        const message = error.response.data?.message || error.message;

        if (status === HttpStatus.BAD_REQUEST) {
          throw new BadRequestException(`SMS gönderilemedi: ${message}`);
        }

        throw new InternalServerErrorException(`SMS gönderilemedi: ${message}`);
      }

      throw new InternalServerErrorException(
        `Bilinmeyen bir hata oluştu: ${error.message}`,
      );
    }
  }

  async getMyEsims(userId: number): Promise<Esim[]> {
    try {
      const esims = await this.databaseService.prisma.esim.findMany({
        where: { userId },
      });

      if (!esims?.length) {
        throw new NotFoundException(
          `No eSIMs found for user with ID: ${userId}`,
        );
      }

      return esims;
    } catch (error) {
      // Log error for debugging
      this.logger.error(`Failed to fetch eSIMs for user ${userId}`, {
        error: error.message,
        stack: error.stack,
      });

      // Handle Prisma specific errors
      if (error instanceof PrismaClientKnownRequestError) {
        switch (error.code) {
          case 'P2025':
            throw new NotFoundException('Requested resource not found');
          default:
            throw new InternalServerErrorException('Database operation failed');
        }
      }

      if (error.status) {
        throw error;
      }

      throw new InternalServerErrorException('An unexpected error occurred');
    }
  }

  async findByIccid(iccid: string): Promise<any> {
    try {
      const esim = await this.databaseService.prisma.esim.findUnique({
        where: {
          iccid,
        },
      });

      return esim;
    } catch (error) {
      throw new Error(error.message);
    }
  }

  async findEsimsByPhoneNumber(phone: string): Promise<Esim[]> {
    return this.databaseService.prisma.esim.findMany({
      where: { user: { phone } },
    });
  }

  async deleteEsim(
    iccid: string,
    userId: number,
  ): Promise<{ message: string }> {
    try {
      const esim = await this.databaseService.prisma.esim.findFirst({
        where: {
          iccid,
          userId,
        },
        include: {
          plan: true,
        },
      });

      if (!esim) {
        throw new UnauthorizedException(
          'You do not have permission to delete this eSIM.',
        );
      }

      const mayaResponse = await axios.delete(
        `https://api.maya.net/connectivity/v1/esim/${iccid}`,
        {
          headers: {
            Authorization: this.configService.get<string>('MAYA_AUTH_TOKEN'),
            'Content-Type': 'application/json',
          },
        },
      );

      if (mayaResponse.status !== HttpStatus.NO_CONTENT) {
        throw new BadRequestException(
          `Failed to delete eSIM from Maya API: ${mayaResponse.data.message}`,
        );
      }

      await this.databaseService.prisma.plan.deleteMany({
        where: { esimId: esim.id },
      });

      await this.databaseService.prisma.esim.delete({
        where: { iccid },
      });

      return {
        message:
          'eSIM and its related plans deleted successfully from both local database and Maya API.',
      };
    } catch (error) {
      const status = error.response?.status || InternalServerErrorException;
      const developerMessage = error.response?.data?.message || error.message;

      throw new HttpException(
        `Failed to delete eSIM: ${developerMessage}`,
        status,
      );
    }
  }
}
