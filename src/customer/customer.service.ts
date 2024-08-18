import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { DatabaseService } from 'src/database/database.service';
import { CreateCustomerDto } from './dto/create-customer.dto';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { Customer } from '@prisma/client';

@Injectable()
export class CustomerService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly configService: ConfigService,
  ) {}

  async getCustomers() {}

  async createCustomer(
    createCustomerDto: CreateCustomerDto,
    userId: number,
  ): Promise<Customer> {
    try {
      const { firstName, email } = createCustomerDto;
      const response = await axios.post(
        'https://api.maya.net/connectivity/v1/customer/',
        {
          first_name: firstName,
          email,
        },
        {
          headers: {
            Authorization: this.configService.get<string>('MAYA_AUTH_TOKEN'),
            'Content-Type': 'application/json',
          },
        },
      );

      if (response.status !== HttpStatus.CREATED) {
        throw new HttpException(
          `Customer creation failed: ${response.data.message}`,
          HttpStatus.BAD_REQUEST,
        );
      }

      const customerData = response.data.customer;

      const newCustomer = await this.databaseService.client.customer.create({
        data: {
          mayaId: customerData.id,
          firstName: customerData.first_name,
          lastName: customerData.last_name,
          email: customerData.email,
          country: customerData.country,
          phoneMobile: customerData.phone_mobile,
          orgName: customerData.org_name,
          orgUrl: customerData.org_url,
          tag: customerData.tag,
          user: {
            connect: {
              id: userId,
            },
          },
        },
      });

      return newCustomer;
    } catch (error) {
      const status = error.response?.status || HttpStatus.INTERNAL_SERVER_ERROR;
      const developerMessage =
        error.response?.data?.developer_message || error.message;

      throw new HttpException(
        `Customer creation failed: ${developerMessage}`,
        status,
      );
    }
  }
}
