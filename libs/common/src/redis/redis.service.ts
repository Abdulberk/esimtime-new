import { Inject, Injectable } from '@nestjs/common';
import { Redis } from 'ioredis';
import { ConfigService } from '@nestjs/config';
import { RedisRepository } from './redis.repository';
import { RedisPrefixEnum } from './enums/redis-prefix.enum';

const OTP_EXPIRATION_TIME = 300;
@Injectable()
export class RedisService {
  constructor(
    @Inject(RedisRepository) private readonly redisRepository: RedisRepository,
  ) {}

  getClient(): Redis {
    return this.redisRepository.getClient();
  }

  async publishMessage(channel: string, message: string): Promise<void> {
    await this.redisRepository.publish(channel, message);
  }

  async subscribeToChannel(
    channel: string,
    handler: (message: string) => void,
  ): Promise<void> {
    await this.redisRepository.subscribe(channel, handler);
  }

  async storeOtp(phone: string, otp: string): Promise<void> {
    await this.redisRepository.set(RedisPrefixEnum.OTP, phone, otp);
    await this.redisRepository.expire(
      RedisPrefixEnum.OTP,
      phone,
      OTP_EXPIRATION_TIME,
    );
  }

  async getOtp(phone: string): Promise<string | null> {
    return this.redisRepository.get(RedisPrefixEnum.OTP, phone);
  }

  async deleteOtp(phone: string): Promise<void> {
    await this.redisRepository.delete(RedisPrefixEnum.OTP, phone);
  }

  async set(
    key: string,
    value: string,
    expiryInSeconds?: number,
  ): Promise<void> {
    await this.redisRepository.set(key, value, expiryInSeconds);
  }


  async get(key: string): Promise<string | null> {
    return await this.redisRepository.get(key);
  }

 
  async delete(key: string): Promise<void> {
    await this.redisRepository.delete(key);
  }
}
