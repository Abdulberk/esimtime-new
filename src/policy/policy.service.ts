import {
  Inject,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { PolicyResponse } from './interfaces/policy.interface';
import { PolicyType } from '@prisma/client';
import { RedisService } from '@app/common/redis/redis.service';
import { DatabaseService } from 'src/database/database.service';
import { RedisPrefixEnum } from '@app/common/redis/enums/redis-prefix.enum';

@Injectable()
export class PolicyService {
  private readonly CACHE_TTL = 3600;

  private readonly logger = new Logger(PolicyService.name);
  constructor(
    private databaseService: DatabaseService,
    private readonly redisService: RedisService,
  ) {}

  async getPolicy(
    type: PolicyType,
    locale: string = 'en',
  ): Promise<PolicyResponse> {
    const cacheKey = `${type}:${locale}`;

    try {
      const cached = await this.redisService.get(
        RedisPrefixEnum.POLICY,
        cacheKey,
      );
      if (cached) {
        this.logger.debug(`Cache hit for policy ${type}`);
        return JSON.parse(cached);
      }

      const policy = await this.databaseService.prisma.policy.findFirst({
        where: {
          type,
          isActive: true,
        },
        orderBy: {
          updatedAt: 'desc',
        },
      });

      if (!policy) {
        throw new NotFoundException(`Policy ${type} not found`);
      }

      const response: PolicyResponse = {
        id: policy.id,
        type: policy.type,
        version: policy.version,
        content: locale === 'en' ? policy.contentEn : policy.contentTr,
        title: locale === 'en' ? policy.titleEn : policy.titleTr,
        lastUpdated: policy.updatedAt,
      };

      await this.redisService.set(
        RedisPrefixEnum.POLICY,
        cacheKey,
        JSON.stringify(response),
        this.CACHE_TTL,
      );

      return response;
    } catch (error) {
      this.logger.error(`Error fetching policy ${type}:`, error);
      throw new InternalServerErrorException('Failed to fetch policy');
    }
  }

  async getAllPolicies(locale: string = 'en'): Promise<PolicyResponse[]> {
    const cacheKey = `all:${locale}`;

    try {
      const cached = await this.redisService.get(
        RedisPrefixEnum.POLICY,
        cacheKey,
      );
      if (cached) return JSON.parse(cached);

      const policies = await this.databaseService.prisma.policy.findMany({
        where: {
          isActive: true,
        },
        orderBy: {
          type: 'asc',
        },
      });

      const response = policies.map((policy) => ({
        id: policy.id,
        type: policy.type,
        version: policy.version,
        content: locale === 'en' ? policy.contentEn : policy.contentTr,
        title: locale === 'en' ? policy.titleEn : policy.titleTr,
        lastUpdated: policy.updatedAt,
      }));

      await this.redisService.set(
        RedisPrefixEnum.POLICY,
        cacheKey,
        JSON.stringify(response),
        this.CACHE_TTL,
      );

      return response;
    } catch (error) {
      this.logger.error('Error fetching all policies:', error);
      throw new InternalServerErrorException('Failed to fetch policies');
    }
  }
}
