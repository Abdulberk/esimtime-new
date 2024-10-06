import {
  Injectable,
  HttpException,
  HttpStatus,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DatabaseService } from 'src/database/database.service';
import { CreateProductTemplateDTO } from './dto/create-product.dto';
import axios from 'axios';
import { Prisma, TemplateGroup } from '@prisma/client';
import { TemplateType } from './interfaces/filter-products.interface';
import { FilterProductDTO } from './dto/filter-products.dto';
import { RedisService } from '@app/common/redis/redis.service';
import { S3Service } from 'src/s3/s3.service';
import { LoggerService } from '@app/common';
import { Cron, CronExpression } from '@nestjs/schedule';

@Injectable()
export class ProductService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly configService: ConfigService,
    private readonly redisService: RedisService,
    private readonly s3Service: S3Service,
    private readonly logger: LoggerService,
  ) {}

  async createProductTemplate(createProductDTO: CreateProductTemplateDTO) {
    const {
      templateName,
      templateGroup,
      region,
      validCountries,
      trafficPolicyId,
      maxDataAllowance,
      validityDays,
      price,
      inShowcase,
    } = createProductDTO;
    console.log(createProductDTO);
    try {
      console.log('Creating Plan Type');
      const planTypeResponse = await axios.post(
        'https://api.maya.net/connectivity/v1/plan-type',
        {
          name: templateName,
          data_quota_mb: maxDataAllowance,
          validity_days: validityDays,
          countries_enabled: validCountries,
          policy_id: trafficPolicyId,
        },
        {
          headers: {
            Authorization: this.configService.get<string>('MAYA_AUTH_TOKEN'),
            'Content-Type': 'application/json',
          },
        },
      );

      console.log('Plan Type created');
      console.log(planTypeResponse);

      if (planTypeResponse.status !== 201) {
        throw new HttpException(
          `Plan Type creation failed: ${planTypeResponse.data.message}`,
          HttpStatus.BAD_REQUEST,
        );
      }

      const planTypeData = planTypeResponse.data.plan_type;

      const newPlanType = await this.databaseService.prisma.planType.create({
        data: {
          id: planTypeData.uid,
          name: planTypeData.name,
          dataQuotaMb: planTypeData.data_quota_mb,
          validityDays: planTypeData.validity_days,
          countries: planTypeData.countries_enabled,
          policyId: planTypeData.policy_id,
        },
      });

      if (!newPlanType) {
        throw new InternalServerErrorException(
          'Failed to save Plan Type to the database.',
        );
      }

      const randomImageUrl =
        await this.s3Service.getRandomImageFromFolder('product/covers/');

      const productTemplate =
        await this.databaseService.prisma.productTemplate.create({
          data: {
            templateName,
            templateGroup,
            region,
            validCountry: validCountries,
            trafficPolicyId,
            trafficPolicyName: planTypeData.policy_name,
            maxDataAllowance,
            validityDays,
            price,
            inShowCase: inShowcase,
            planTypeId: newPlanType.id,
            primaryImageUrl: randomImageUrl,
          },
        });

      return productTemplate;
    } catch (error) {
      console.error('Full Error Details:', error);

      const status = error.response?.status || HttpStatus.INTERNAL_SERVER_ERROR;
      const developerMessage =
        error.response?.data?.message ||
        error.message ||
        'Unexpected error occurred';

      throw new HttpException(
        `Product creation failed: ${developerMessage}`,
        status,
      );
    }
  }

  async getAllProductTemplates() {
    return await this.databaseService.prisma.productTemplate.findMany();
  }

  async filterProducts(query: FilterProductDTO) {
    const { type, country, region } = query;
    try {
      const enumType = this.getEnumValueFromString(type, TemplateGroup);

      if (!enumType) {
        throw new Error('Invalid template group');
      }

      const whereClause: Prisma.ProductTemplateWhereInput = {
        templateGroup: enumType,
      };

      if (type === TemplateGroup.LOCAL.toLowerCase() && country) {
        whereClause.validCountry = { has: country };
      }

      if (type === TemplateGroup.REGIONAL.toLowerCase() && region) {
        whereClause.region = region;
      }

      const products =
        await this.databaseService.prisma.productTemplate.findMany({
          where: whereClause,
        });

      if (!products || products.length === 0) {
        throw new NotFoundException('No products found for the query');
      }

      return products;
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }

      throw new InternalServerErrorException(error.message);
    }
  }

  private getEnumValueFromString<T>(
    value: string,
    enumObject: T,
  ): T[keyof T] | null {
    const enumKey = Object.keys(enumObject).find(
      (key) => key.toLowerCase() === value.toLowerCase(),
    );

    if (enumKey) {
      return enumObject[enumKey as keyof T];
    }

    return null;
  }

  async getProductById(id: number) {
    const product =
      await this.databaseService.prisma.productTemplate.findUnique({
        where: { id },
        include: { planType: true },
      });

    if (!product) {
      throw new NotFoundException('Plan not found');
    }

    await this.redisService.incrementPlanQueryCount(product.id.toString());

    return product;
  }

  @Cron(CronExpression.EVERY_WEEK)
  async syncProductData() {
    this.logger.log('Starting product data sync process with Maya API...');

    try {
      const response = await axios.get(
        'https://api.maya.net/partners/v1/products',
        {
          headers: {
            Authorization: this.configService.get<string>('MAYA_AUTH_TOKEN'),
            'Content-Type': 'application/json',
          },
        },
      );

      const products = response.data.products;

      for (const product of products) {
        try {
          this.logger.log(
            `Syncing product ID: ${product.id}, Name: ${product.name}`,
          );

          
          const planTypeResponse = await axios.post(
            'https://api.maya.net/connectivity/v1/plan-type',
            {
              name: product.name,
              data_quota_mb: product.data_gb * 1024, 
              validity_days: product.duration_days,
              countries_enabled: product.countries_supported,
              policy_id: 14, //fix me
            },
            {
              headers: {
                Authorization:
                  this.configService.get<string>('MAYA_AUTH_TOKEN'),
                'Content-Type': 'application/json',
              },
            },
          );

          if (planTypeResponse.status !== 201) {
            this.logger.error(
              `Plan Type creation failed for product ID: ${product.id}.`,
              planTypeResponse.data,
            );
            continue;
          }

          const planTypeData = planTypeResponse.data.plan_type;

          // Generate a random image URL
          const randomImageUrl =
            await this.s3Service.getRandomImageFromFolder('product/covers/');

          // Upsert ProductTemplate with fetched and generated data
          await this.databaseService.prisma.productTemplate.upsert({
            where: { mayaProductId: product.id },
            update: {
              templateName: product.name,
              maxDataAllowance: product.data_gb * 1024,
              validityDays: product.duration_days,
              price: this.calculatePriceWithMargin(product.price_usd),
              trafficPolicyId: planTypeData.policy_id,
              trafficPolicyName: planTypeData.policy_name,
              primaryImageUrl: randomImageUrl,
            },
            create: {
              mayaProductId: product.id,
              templateName: product.name,
              region: product.country_iso3,
              validCountry: product.countries_supported,
              maxDataAllowance: product.data_gb * 1024,
              validityDays: product.duration_days,
              price: this.calculatePriceWithMargin(product.price_usd),
              trafficPolicyId: planTypeData.policy_id,
              trafficPolicyName: planTypeData.policy_name,
              planTypeId: planTypeData.uid,
              primaryImageUrl: randomImageUrl,
            },
          });

          this.logger.log(`Successfully synced product ID: ${product.id}`);
        } catch (error) {
          this.logger.error(
            `Failed to sync product ID: ${product.id}. Error: ${error.message}`,
            error.stack,
          );
        }
      }

      this.logger.log('Completed product data sync process.');
    } catch (error) {
      this.logger.error(
        `Error syncing product data: ${error.message}`,
        error.stack,
      );
    }
  }

  calculatePriceWithMargin(mayaPrice: number): number {
    const marginPercentage = 1.2;
    return Math.round(mayaPrice * marginPercentage * 100) / 100;
  }

  async getMostPopularProducts(limit: number = 6) {
    try {
      const topQueriedProductIds =
        await this.redisService.getTopQueriedPlans(limit);

      if (!topQueriedProductIds || topQueriedProductIds.length === 0) {
        throw new Error('No product IDs found in Redis');
      }

      const productIds = topQueriedProductIds.map((id) => Number(id));

      const topProducts =
        await this.databaseService.prisma.productTemplate.findMany({
          where: { id: { in: productIds } },
        });

      if (topProducts.length === 0) {
        throw new Error(
          'No products found in the database for the provided IDs',
        );
      }

      return topProducts;
    } catch (error) {
      console.error('Error fetching popular products:', error.message);
      throw new InternalServerErrorException(
        'Failed to fetch popular products',
      );
    }
  }
}
