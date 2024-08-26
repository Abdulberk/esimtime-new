import { Inject, Injectable } from '@nestjs/common';
import { Redis } from 'ioredis';
import { ConfigService } from '@nestjs/config';
import { RedisRepository } from './redis.repository';




const oneDayInSeconds = 60 * 60 * 24;
const tenMinutesInSeconds = 60 * 10;
const fiveMinutesInSeconds = 60 * 5;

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
}
