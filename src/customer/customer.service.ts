import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  InternalServerErrorException,
  UnauthorizedException,
} from '@nestjs/common';
import { DatabaseService } from 'src/database/database.service';
import { CreateCustomerDto } from './dto/create-customer.dto';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { Customer } from '@prisma/client';

function jsonBigIntReplacer(key: string, value: any) {
  return typeof value === 'bigint' ? value.toString() : value;
}

@Injectable()
export class CustomerService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly configService: ConfigService,
  ) {}

  async getCustomers(): Promise<Customer[]> {
    try {
      const customers = await this.databaseService.prisma.customer.findMany({
        include: {
          esims: {
            include: {
              plan: {
                include: {
                  planType: true,
                },
              },
            },
          },
        },
      });

      const serializedCustomers = JSON.parse(
        JSON.stringify(customers, jsonBigIntReplacer),
      );

      return serializedCustomers;
    } catch (error) {
      throw new InternalServerErrorException(
        'Failed to fetch customers with related data',
      );
    }
  }

  async getCustomerById(id: number, userId: number): Promise<Customer> {
    try {
      const customer = await this.databaseService.prisma.customer.findFirst({
        where: { id: Number(id), userId: userId },
        include: {
          esims: {
            include: {
              plan: {
                include: {
                  planType: true,
                },
              },
            },
          },
        },
      });

      if (!customer) {
        throw new UnauthorizedException(
          'You do not have access to this customer',
        );
      }

      const serializedCustomers = JSON.parse(
        JSON.stringify(customer, jsonBigIntReplacer),
      );

      return serializedCustomers;
    } catch (error) {
      if (error instanceof UnauthorizedException) {
        throw error;
      } else {
        throw new InternalServerErrorException('Failed to fetch customer');
      }
    }
  }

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

      const newCustomer = await this.databaseService.prisma.customer.create({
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

  async deleteCustomer(id: number): Promise<{ message: string }> {
    try {
      const customer = await this.databaseService.prisma.customer.findUnique({
        where: { id },
      });

      if (!customer) {
        throw new UnauthorizedException('Customer not found.');
      }

      const mayaResponse = await axios.delete(
        `https://api.maya.net/connectivity/v1/customer/${customer.mayaId}`,
        {
          headers: {
            Authorization: this.configService.get<string>('MAYA_AUTH_TOKEN'),
            'Content-Type': 'application/json',
          },
        },
      );

      if (mayaResponse.status !== HttpStatus.NO_CONTENT) {
        throw new BadRequestException(
          `Failed to delete customer from Maya API: ${mayaResponse.data.message}`,
        );
      }

      await this.databaseService.prisma.customer.delete({
        where: { id },
      });

      return {
        message:
          'Customer deleted successfully from both local database and Maya API.',
      };
    } catch (error) {
      const status = error.response?.status || InternalServerErrorException;
      const developerMessage = error.response?.data?.message || error.message;

      throw new HttpException(
        `Failed to delete customer: ${developerMessage}`,
        status,
      );
    }
  }
}
