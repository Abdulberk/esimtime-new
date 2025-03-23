import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { DatabaseService } from 'src/database/database.service';
import { Prisma } from '@prisma/client';
import {
  ConflictException,
  InternalServerErrorException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';

import { Role, User } from '@prisma/client';
import { UpdateCommunicationSettingsDto } from './dto/communication-settings.dto';
import axios from 'axios';
import { ConfigService } from '@nestjs/config';
import { subDays } from 'date-fns';
import { UserWithBalance } from 'src/webhook/webhook.controller';
import { UserFilterDto } from './dto/user-filter.dto';
import { SendUserMessageDto } from './dto/send-user-message.dto';
import { InjectQueue } from '@nestjs/bull';
import { Queue } from 'bull';
import { SSEService } from 'src/notification/sse/sse.service';

@Injectable()
export class UserService {
  private readonly logger = new Logger(UserService.name);

  constructor(
    private databaseService: DatabaseService,
    private configService: ConfigService,
    @InjectQueue('notifications') private readonly notificationsQueue: Queue,
    private readonly sseService: SSEService,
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
  ): Promise<any> {
    try {
      // Önce kullanıcının ayarlarının var olup olmadığını kontrol et
      const existingSettings =
        await this.databaseService.prisma.communicationSettings.findUnique({
          where: { userId },
        });

      if (!existingSettings) {
        // Ayarlar mevcut değilse, yeni bir kayıt oluştur
        return this.databaseService.prisma.communicationSettings.create({
          data: {
            userId,
            // Varsayılan değerlerle birlikte gelen DTO'daki değerleri birleştir
            emailNotifications: updateSettingsDto.emailNotifications ?? true,
            smsNotifications: updateSettingsDto.smsNotifications ?? false,
            marketingEmails: updateSettingsDto.marketingEmails ?? true,
            dataUsageAlerts: updateSettingsDto.dataUsageAlerts ?? true,
            dataUsageThreshold: updateSettingsDto.dataUsageThreshold ?? 80,
            planExpiryAlert: updateSettingsDto.planExpiryAlert ?? true,
            planExpiryDaysAhead: updateSettingsDto.planExpiryDaysAhead ?? 3,
          },
        });
      }

      // Ayarlar mevcutsa, güncelle
      return this.databaseService.prisma.communicationSettings.update({
        where: { userId },
        data: updateSettingsDto,
      });
    } catch (error) {
      this.logger.error(
        `Error updating communication settings for user ${userId}: ${error.message}`,
        error.stack,
      );
      throw new InternalServerErrorException(
        'Error updating communication settings',
      );
    }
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

    // eslint-disable-next-line @typescript-eslint/no-unused-vars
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

      if (!user) {
        throw new NotFoundException(`User with ID ${id} not found`);
      }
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

  async getUserBalance(userId: number): Promise<number> {
    try {
      const user = await this.databaseService.prisma.user.findUnique({
        where: { id: userId },
      });

      if (!user) {
        throw new NotFoundException(`User with ID ${userId} not found`);
      }

      const accountBalance =
        await this.databaseService.prisma.accountBalance.findUnique({
          where: { userId: userId },
        });

      if (!accountBalance) {
        return 0;
      }

      await this.databaseService.prisma.userActivity.create({
        data: {
          userId: userId,
          action: 'BALANCE_CHECKED',
          details: { checkedBy: 'ADMIN' },
        },
      });

      return accountBalance.balance;
    } catch (error) {
      this.logger.error(
        `Error getting user balance: ${error.message}`,
        error.stack,
      );
      throw new InternalServerErrorException('Error retrieving user balance');
    }
  }

  async findUsers(filters: UserFilterDto) {
    const {
      name,
      email,
      phone,
      role,
      isEmailVerified,
      status,
      createdFrom,
      createdTo,
      minBalance,
      maxBalance,
      page = 1,
      limit = 10,
      sortBy = 'createdAt',
      sortDirection = 'desc',
    } = filters;
    try {
      const where: Prisma.UserWhereInput = {};
      if (name) {
        where.name = { contains: name, mode: Prisma.QueryMode.insensitive };
      }
      if (email) {
        where.email = { contains: email, mode: Prisma.QueryMode.insensitive };
      }
      if (phone) {
        where.phone = { contains: phone };
      }
      if (role && role.length > 0) {
        where.role = { in: role };
      }
      if (isEmailVerified !== undefined) {
        where.isEmailVerified = isEmailVerified;
      }
      if (status) {
        where.status = status;
      }
      if (createdFrom || createdTo) {
        where.createdAt = {};
        if (createdFrom) {
          where.createdAt.gte = createdFrom;
        }
        if (createdTo) {
          where.createdAt.lte = createdTo;
        }
      }

      if (minBalance !== undefined || maxBalance !== undefined) {
        const balanceFilter: Prisma.FloatFilter = {};
        if (minBalance !== undefined) {
          balanceFilter.gte = minBalance;
        }
        if (maxBalance !== undefined) {
          balanceFilter.lte = maxBalance;
        }

        where.balance = {
          is: {
            balance: balanceFilter,
          },
        };
      }

      const total = await this.databaseService.prisma.user.count({ where });

      let orderByQuery = {};
      if (sortBy === 'balance') {
        orderByQuery = {
          balance: {
            balance: sortDirection,
          },
        };
      } else {
        orderByQuery = { [sortBy]: sortDirection };
      }

      const users = await this.databaseService.prisma.user.findMany({
        where,
        include: {
          balance: true,
          customer: {
            select: {
              id: true,
              mayaId: true,
              firstName: true,
              lastName: true,
              country: true,
            },
          },
          esims: {
            select: {
              id: true,
              iccid: true,
              status: true,
            },
            take: 5,
          },
          plans: {
            select: {
              id: true,
              status: true,
              startTime: true,
              endTime: true,
            },
            take: 5,
            orderBy: { createdAt: 'desc' },
          },
        },
        skip: (page - 1) * limit,
        take: limit,
        orderBy: orderByQuery,
      });

      return {
        data: users,
        meta: {
          total,
          page,
          limit,
          totalPages: Math.ceil(total / limit),
        },
      };
    } catch (error) {
      this.logger.error(`Error finding users: ${error.message}`, error.stack);
      throw new InternalServerErrorException('Error retrieving users');
    }
  }

  async searchUsers(query: string, limitParam: any = 5) {
    try {
      const limit =
        typeof limitParam === 'string'
          ? parseInt(limitParam, 10)
          : Number(limitParam);

      const safeLimit = !isNaN(limit) && limit > 0 ? limit : 5;

      if (!query || query.trim().length === 0) {
        return { data: [], meta: { total: 0 } };
      }

      const searchTerm = query.trim();

      const where: Prisma.UserWhereInput = {
        OR: [
          {
            name: { contains: searchTerm, mode: Prisma.QueryMode.insensitive },
          },
          {
            email: { contains: searchTerm, mode: Prisma.QueryMode.insensitive },
          },
        ],
      };

      const total = await this.databaseService.prisma.user.count({ where });

      const users = await this.databaseService.prisma.user.findMany({
        where,
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          status: true,
          createdAt: true,
          balance: {
            select: {
              balance: true,
            },
          },
        },
        take: safeLimit,
        orderBy: { name: 'asc' },
      });

      return {
        data: users,
        meta: {
          total,
        },
      };
    } catch (error) {
      this.logger.error(`Error searching users: ${error.message}`, error.stack);
      throw new InternalServerErrorException('Error searching users');
    }
  }

  async activateUser(userId: number): Promise<User> {
    const user = await this.databaseService.prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      throw new NotFoundException(`User with ID ${userId} not found`);
    }

    return this.databaseService.prisma.user.update({
      where: { id: userId },
      data: { status: 'ACTIVE' },
    });
  }

  async deactivateUser(userId: number): Promise<User> {
    const user = await this.databaseService.prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      throw new NotFoundException(`User with ID ${userId} not found`);
    }

    return this.databaseService.prisma.user.update({
      where: { id: userId },
      data: { status: 'INACTIVE' },
    });
  }

  async verifyUserEmail(userId: number): Promise<User> {
    const user = await this.databaseService.prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      throw new NotFoundException(`User with ID ${userId} not found`);
    }

    return this.databaseService.prisma.user.update({
      where: { id: userId },
      data: { isEmailVerified: true },
    });
  }

  async getUserActivity(userId: number, limit: number = 50) {
    const user = await this.databaseService.prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      throw new NotFoundException(`User with ID ${userId} not found`);
    }

    // Bu metod, varsayımsal bir "UserActivity" tablosundan veri çekecektir
    // Bu tabloyu schema.prisma'ya eklemek gerekir
    return this.databaseService.prisma.$queryRaw`
      SELECT * FROM "UserActivity" 
      WHERE "userId" = ${userId} 
      ORDER BY "createdAt" DESC 
      LIMIT ${limit}
    `;
  }

  async getUserPlans(userId: number, status?: string) {
    const user = await this.databaseService.prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      throw new NotFoundException(`User with ID ${userId} not found`);
    }

    const where: Prisma.PlanWhereInput = { userId };

    if (status) {
      where.status = status as any;
    }

    return this.databaseService.prisma.plan.findMany({
      where,
      include: {
        esim: true,
        planType: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getUserPaymentHistory(
    userId: number,
    page: number = 1,
    limit: number = 10,
  ) {
    const user = await this.databaseService.prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      throw new NotFoundException(`User with ID ${userId} not found`);
    }

    const total = await this.databaseService.prisma.order.count({
      where: { userId },
    });

    const payments = await this.databaseService.prisma.order.findMany({
      where: { userId },
      include: {
        product: {
          select: {
            templateName: true,
            price: true,
          },
        },
      },
      skip: (page - 1) * limit,
      take: limit,
      orderBy: { createdAt: 'desc' },
    });

    return {
      data: payments,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async getUserEsims(userId: number) {
    const user = await this.databaseService.prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      throw new NotFoundException(`User with ID ${userId} not found`);
    }

    return this.databaseService.prisma.esim.findMany({
      where: { userId },
      include: {
        plan: {
          select: {
            id: true,
            status: true,
            startTime: true,
            endTime: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async sendMessageToUser(
    userId: number,
    messageDto: SendUserMessageDto,
  ): Promise<any> {
    try {
      // Kullanıcıyı bul
      const user = await this.databaseService.prisma.user.findUnique({
        where: { id: userId },
      });

      if (!user) {
        throw new NotFoundException(`User with ID ${userId} not found`);
      }

      // Mesajı veritabanına kaydet
      const savedMessage = await this.databaseService.prisma.userMessage.create(
        {
          data: {
            userId,
            subject: messageDto.subject,
            content: messageDto.message,
            sendEmail: messageDto.sendEmail,
            sendSms: messageDto.sendSms,
            sendInApp: messageDto.sendInApp,
            priority: messageDto.priority,
            status: 'PENDING',
          },
        },
      );

      // Mesajı kuyruğa ekle
      await this.notificationsQueue.add(
        'user-message',
        { userId, messageId: savedMessage.id },
        {
          priority:
            messageDto.priority === 'HIGH'
              ? 1
              : messageDto.priority === 'NORMAL'
                ? 5
                : 10,
          attempts: 3,
          backoff: { type: 'exponential', delay: 5000 },
        },
      );

      return {
        success: true,
        messageId: savedMessage.id,
        status: 'QUEUED',
      };
    } catch (error) {
      this.logger.error(
        `Error queueing message for user ${userId}: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  async getUserNotifications(
    userId: number,
    includeRead: boolean = false,
    page: number = 1,
    limit: number = 20,
  ): Promise<any> {
    const where: Prisma.UserNotificationWhereInput = { userId };

    if (!includeRead) {
      where.isRead = false;
    }

    const total = await this.databaseService.prisma.userNotification.count({
      where,
    });

    const notifications =
      await this.databaseService.prisma.userNotification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      });

    return {
      data: notifications,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
        unreadCount: includeRead
          ? await this.databaseService.prisma.userNotification.count({
              where: { userId, isRead: false },
            })
          : total,
      },
    };
  }

  async markNotificationAsRead(
    userId: number,
    notificationId: string,
  ): Promise<any> {
    try {
      // First check if the notification exists and belongs to the user
      const notification =
        await this.databaseService.prisma.userNotification.findFirst({
          where: {
            id: notificationId,
            userId: userId,
          },
        });

      if (!notification) {
        throw new NotFoundException('Notification not found');
      }

      // Update the notification to mark it as read
      const updatedNotification =
        await this.databaseService.prisma.userNotification.update({
          where: { id: notificationId },
          data: { isRead: true, updatedAt: new Date() },
        });

      // Send SSE notification to client about the updated notification
      this.sseService.sendNotificationToUser(userId, {
        type: 'NOTIFICATION_READ',
        notificationId: notificationId,
        timestamp: new Date().toISOString(),
      });

      return {
        success: true,
        notification: updatedNotification,
      };
    } catch (error) {
      this.logger.error(
        `Error marking notification as read: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  async markAllNotificationsAsRead(userId: number): Promise<any> {
    try {
      // Update all unread notifications for the user
      const result =
        await this.databaseService.prisma.userNotification.updateMany({
          where: {
            userId: userId,
            isRead: false,
          },
          data: {
            isRead: true,
            updatedAt: new Date(),
          },
        });

      // Send SSE notification to client that all notifications have been read
      if (result.count > 0) {
        this.sseService.sendNotificationToUser(userId, {
          type: 'ALL_NOTIFICATIONS_READ',
          count: result.count,
          timestamp: new Date().toISOString(),
        });
      }

      return {
        success: true,
        count: result.count,
        message: `${result.count} notifications marked as read`,
      };
    } catch (error) {
      this.logger.error(
        `Error marking all notifications as read: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }
}
