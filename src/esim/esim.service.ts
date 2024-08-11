import { Injectable, HttpException, HttpStatus } from '@nestjs/common';
import axios from 'axios';
import { ConfigService } from '@nestjs/config';
import { CreateEsimDto } from './dto/create-esim.dto';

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

      if (response.status !== 201) {
        throw new HttpException(
          `eSIM creation failed: ${response.data.message}`,
          HttpStatus.BAD_REQUEST,
        );
      }

      return response.data;
    } catch (error) {
      throw new HttpException(
        `eSIM creation failed: ${error.response?.data?.message || error.message}`,
        HttpStatus.BAD_REQUEST,
      );
    }
  }


}
