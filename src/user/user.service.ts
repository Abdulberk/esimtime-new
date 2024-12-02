import { Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from 'src/database/database.service';
import { Prisma } from '@prisma/client';
import {
  ConflictException,
  InternalServerErrorException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { Role, User } from '.prisma/client';
import { UpdateCommunicationSettingsDto } from './dto/communication-settings.dto';
import axios from 'axios';
import { ConfigService } from '@nestjs/config';
import { subDays } from 'date-fns';
import { UserWithBalance } from 'src/webhook/webhook.controller';

@Injectable()
export class UserService {
  constructor(
    private databaseService: DatabaseService,
    private configService: ConfigService,
  ) {}
  async create(createUserDto: Prisma.UserCreateInput): Promise<Partial<User>> {
    try {
      const user = await this.databaseService.prisma.user.findUnique({
        where: {
          email: createUserDto.email,
        },
      });
      if (user) {
        throw new ConflictException('User already exists');
      }
      const rounds = 10;
      const salt = bcrypt.genSaltSync(rounds);
      const hashedPassword = await bcrypt.hash(createUserDto.password, salt);
      const newUser = this.databaseService.prisma.user.create({
        data: {
          ...createUserDto,
          password: hashedPassword,
          phone: createUserDto.phone,
          balance: {
            create: {
              balance: 0,
            },
          },
        },
        include: { balance: true },
      });

      return newUser;
    } catch (error) {
      if (error instanceof ConflictException) {
        throw error;
      }
      throw new InternalServerErrorException(error.message);
    }
  }

  async getCommunicationSettings(userId: number) {
    const settings =
      await this.databaseService.prisma.communicationSettings.findFirst({
        where: { userId },
      });

    if (!settings) {
      throw new NotFoundException('User communication settings not found');
    }

    return settings;
  }

  async updateCommunicationSettings(
    userId: number,
    updateSettingsDto: UpdateCommunicationSettingsDto,
  ) {
    return this.databaseService.prisma.communicationSettings.update({
      where: { userId },
      data: updateSettingsDto,
    });
  }

  async update(
    id: number,
    updateUserDto: Prisma.UserUpdateInput,
  ): Promise<Partial<User>> {
    const updatedProfile = await this.databaseService.prisma.user.update({
      where: {
        id: id,
      },
      data: updateUserDto,
    });

    const { password, ...result } = updatedProfile;
    return result;
  }

  async updateUserRole(userId: number, role: Role): Promise<User> {
    return this.databaseService.prisma.user.update({
      where: { id: userId },
      data: { role },
    });
  }
  async findByEmail(
    email: string,
  ): Promise<User & { remoteCustomerId: string; customerId: number }> {
    try {
      const user = await this.databaseService.prisma.user.findUnique({
        where: {
          email: email,
        },
        include: {
          customer: {
            select: { id: true, mayaId: true },
          },
        },
      });

      if (!user) return null;

      const { customer, ...userWithoutCustomer } = user;

      return {
        ...userWithoutCustomer,
        customerId: customer?.id,
        remoteCustomerId: customer?.mayaId,
      };
    } catch (error) {
      throw new InternalServerErrorException(error.message);
    }
  }

  async findById(id: number): Promise<User> {
    try {
      const user = await this.databaseService.prisma.user.findUnique({
        where: {
          id: id,
        },
      });
      return user;
    } catch (error) {
      throw new InternalServerErrorException(error.message);
    }
  }

  async findAll(): Promise<any> {
    return this.databaseService.prisma.user.findMany({
      include: { balance: true },
      orderBy: { createdAt: 'desc' },
      take: 10,
      skip: 0,
    });
  }

  async updateUserBalance(
    userId: number,
    amount: number,
  ): Promise<UserWithBalance> {
    console.log('userId: ', userId, 'amount: ', amount);
    const updatedUser = await this.databaseService.prisma.user.update({
      where: { id: userId },
      data: {
        balance: {
          upsert: {
            create: { balance: amount },
            update: { balance: { increment: amount } },
          },
        },
      },
      include: {
        balance: true,
      },
    });

    return updatedUser;
  }

  async getBalanceByPhoneNumber(phone: string): Promise<number> {
    const user = await this.databaseService.prisma.user.findFirst({
      where: { phone },
      select: { balance: true },
    });

    if (!user) {
      throw new Error('User not found');
    }

    return user.balance.balance;
  }

  async getDailyStats(userId: number) {
    const today = new Date();
    const last30Days = Array.from({ length: 30 }, (_, i) =>
      subDays(today, i),
    ).reverse();

    const stats = await Promise.all(
      last30Days.map(async (date) => {
        const esims = await this.databaseService.prisma.esim.count({
          where: {
            userId,
            createdAt: { gte: date, lt: subDays(date, -1) },
          },
        });

        const plans = await this.databaseService.prisma.plan.count({
          where: {
            userId,
            createdAt: { gte: date, lt: subDays(date, -1) },
          },
        });

        return esims > 0 || plans > 0
          ? { date: date.toISOString().split('T')[0], esims, plans }
          : null;
      }),
    );

    const filteredStats = stats.filter((entry) => entry !== null) as {
      date: string;
      esims: number;
      plans: number;
    }[];

    const statsWithChange = filteredStats.map((current, i) => {
      if (i === 0) return { ...current, esimChange: 0, planChange: 0 };

      const previous = filteredStats[i - 1];
      const esimChange =
        ((current.esims - previous.esims) / previous.esims) * 100 || 0;
      const planChange =
        ((current.plans - previous.plans) / previous.plans) * 100 || 0;

      return { ...current, esimChange, planChange };
    });

    return { stats: statsWithChange };
  }

  async getAccountBalance(): Promise<any> {
    try {
      const response = await axios.get(
        'https://api.maya.net/connectivity/v1/account/balance',
        {
          headers: {
            Authorization: this.configService.get<string>('MAYA_AUTH_TOKEN'),
            'Content-Type': 'application/json',
          },
        },
      );
      return response.data.account;
    } catch (error) {
      throw new InternalServerErrorException('Error fetching account balance');
    }
  }
}
