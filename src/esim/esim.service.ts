import {
  Injectable,
  HttpException,
  HttpStatus,
  BadRequestException,
  InternalServerErrorException,
} from '@nestjs/common';
import axios from 'axios';
import { ConfigService } from '@nestjs/config';
import { CreateEsimDto } from './dto/create-esim.dto';
import { SendSMSDto } from './dto/send-sms.dto';

@Injectable()
export class EsimService {
  constructor(private configService: ConfigService) {}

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
}
