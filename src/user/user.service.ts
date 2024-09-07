import { Injectable } from '@nestjs/common';
import { DatabaseService } from 'src/database/database.service';
import { Prisma } from '@prisma/client';
import {
  ConflictException,
  InternalServerErrorException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { Role, User } from '.prisma/client';

@Injectable()
export class UserService {
  constructor(private databaseService: DatabaseService) {}
  async create(createUserDto: Prisma.UserCreateInput): Promise<Partial<User>> {
    try {
      const user = await this.databaseService.client.user.findUnique({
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
      const newUser = this.databaseService.client.user.create({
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

  async update(
    id: number,
    updateUserDto: Prisma.UserUpdateInput,
  ): Promise<Partial<User>> {
    const updatedProfile = await this.databaseService.client.user.update({
      where: {
        id: id,
      },
      data: updateUserDto,
    });

    const { password, ...result } = updatedProfile;
    return result;
  }

  async updateUserRole(userId: number, role: Role): Promise<User> {
    return this.databaseService.client.user.update({
      where: { id: userId },
      data: { role },
    });
  }
  async findByEmail(email: string): Promise<User> {
    try {
      const user = await this.databaseService.client.user.findUnique({
        where: {
          email: email,
        },
      });
      return user;
    } catch (error) {
      throw new InternalServerErrorException(error.message);
    }
  }

  async findById(id: number): Promise<User> {
    try {
      const user = await this.databaseService.client.user.findUnique({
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
    return this.databaseService.client.user.findMany({
      cacheStrategy: { ttl: 60 },
    });
  }

  async updateUserBalance(userId: number, amount: number) {
    console.log('userId: ', userId, 'amount: ', amount);
    await this.databaseService.client.user.update({
      where: { id: userId },
      data: { balance: { update: { balance: { increment: amount } } } },
    });
  }

  async getBalanceByPhoneNumber(phone: string): Promise<number> {
    const user = await this.databaseService.client.user.findFirst({
      where: { phone },
      select: { balance: true },
    });

    if (!user) {
      throw new Error('User not found');
    }

    return user.balance.balance;
  }
}
