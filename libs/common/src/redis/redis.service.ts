import { Inject, Injectable } from '@nestjs/common';
import { Redis } from 'ioredis';
import { RedisRepository } from './redis.repository';
import { RedisPrefixEnum } from './enums/redis-prefix.enum';

const OTP_EXPIRATION_TIME = 300;
@Injectable()
export class RedisService {
  private readonly PLAN_QUERY_COUNTS_KEY = 'plan-query-counts';
  private readonly COUNTRY_QUERY_COUNTS_KEY = 'country-query-counts';
  private readonly REGION_QUERY_COUNTS_KEY = 'region-query-counts';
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
    prefix: string,
    key: string,
    value: string,
    expiryInSeconds?: number,
  ): Promise<void> {
    await this.redisRepository.set(prefix, key, value);
    if (expiryInSeconds) {
      await this.redisRepository.expire(prefix, key, expiryInSeconds);
    }
  }

  async get(prefix: string, key: string): Promise<string | null> {
    return await this.redisRepository.get(prefix, key);
  }

  async delete(prefix: string, key: string): Promise<void> {
    await this.redisRepository.delete(prefix, key);
  }

  async incrementPlanQueryCount(planId: string): Promise<void> {
    try {
      await this.redisRepository.zincrby(this.PLAN_QUERY_COUNTS_KEY, 1, planId);
    } catch (error) {
      console.error('Error incrementing plan query count:', error);
    }
  }

  async getTopQueriedPlans(limit: number = 6): Promise<string[]> {
    try {
      return await this.redisRepository.zrevrange(
        this.PLAN_QUERY_COUNTS_KEY,
        0,
        limit - 1,
      );
    } catch (error) {
      console.error('Error getting top queried plans:', error);
      return [];
    }
  }

  async setSession(
    telegramUserId: number,
    sessionData: any,
    expiryInSeconds = 1800,
  ): Promise<void> {
    const sessionKey = `session:user:${telegramUserId}`;
    await this.redisRepository.set(
      RedisPrefixEnum.SESSION,
      sessionKey,
      JSON.stringify(sessionData),
    );
    await this.redisRepository.expire(
      RedisPrefixEnum.SESSION,
      sessionKey,
      expiryInSeconds,
    );
  }

  async getSession(telegramUserId: number): Promise<any | null> {
    const sessionKey = `session:user:${telegramUserId}`;
    const sessionData = await this.redisRepository.get(
      RedisPrefixEnum.SESSION,
      sessionKey,
    );
    return sessionData ? JSON.parse(sessionData) : null;
  }

  async deleteSession(telegramUserId: number): Promise<void> {
    const sessionKey = `session:user:${telegramUserId}`;
    await this.redisRepository.delete(RedisPrefixEnum.SESSION, sessionKey);
  }

  async incrementCountryQueryCount(countryCode: string): Promise<void> {
    try {
      await this.redisRepository.zincrby(
        this.COUNTRY_QUERY_COUNTS_KEY,
        1,
        countryCode,
      );
    } catch (error) {
      console.error('Error incrementing country query count:', error);
    }
  }

  async getTopQueriedCountries(limit: number = 6): Promise<string[]> {
    try {
      return await this.redisRepository.zrevrange(
        this.COUNTRY_QUERY_COUNTS_KEY,
        0,
        limit - 1,
      );
    } catch (error) {
      console.error('Error getting top queried countries:', error);
      return [];
    }
  }

  async resetCountryQueryCounts(): Promise<void> {
    try {
      await this.redisRepository.delete(this.COUNTRY_QUERY_COUNTS_KEY, '');
    } catch (error) {
      console.error('Error resetting country query counts:', error);
    }
  }

  async resetAllQueryCounts(): Promise<void> {
    try {
      await Promise.all([
        this.redisRepository.delete(this.PLAN_QUERY_COUNTS_KEY, ''),
        this.redisRepository.delete(this.COUNTRY_QUERY_COUNTS_KEY, ''),
        this.redisRepository.delete(this.REGION_QUERY_COUNTS_KEY, ''), 
      ]);
    } catch (error) {
      console.error('Error resetting all query counts:', error);
    }
  }


  async incrementRegionQueryCount(regionCode: string): Promise<void> {
    try {
      await this.redisRepository.zincrby(
        this.REGION_QUERY_COUNTS_KEY,
        1,
        regionCode,
      );
    } catch (error) {
      console.error('Error incrementing region query count:', error);
    }
  }

  async getTopQueriedRegions(limit: number = 6): Promise<string[]> {
    try {
      return await this.redisRepository.zrevrange(
        this.REGION_QUERY_COUNTS_KEY,
        0,
        limit - 1,
      );
    } catch (error) {
      console.error('Error getting top queried regions:', error);
      return [];
    }
  }

  async resetRegionQueryCounts(): Promise<void> {
    try {
      await this.redisRepository.delete(this.REGION_QUERY_COUNTS_KEY, '');
    } catch (error) {
      console.error('Error resetting region query counts:', error);
    }
  }
  
}
