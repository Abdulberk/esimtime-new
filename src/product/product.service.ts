import {
  Injectable,
  HttpException,
  HttpStatus,
  InternalServerErrorException,
  NotFoundException,
  BadRequestException,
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
import { getRandomInt, adjustPrice } from './utils/helper-functions';

@Injectable()
export class ProductService {
  private readonly profitMargin = 0.2;
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly configService: ConfigService,
    private readonly redisService: RedisService,
    private readonly s3Service: S3Service,
    private readonly logger: LoggerService,
  ) {}

  async toggleInShowcase(
    productIds: number[],
    status: boolean,
  ): Promise<string> {
    if (!productIds || productIds.length === 0) {
      throw new BadRequestException('Product IDs must be provided.');
    }

    try {
      const updateResult =
        await this.databaseService.prisma.productTemplate.updateMany({
          where: {
            id: {
              in: productIds,
            },
          },
          data: {
            inShowCase: status,
          },
        });

      this.logger.log(`Updated inShowCase for ${updateResult.count} products.`);

      return `${updateResult.count} products have been updated successfully.`;
    } catch (error) {
      this.logger.error('Failed to update inShowCase values.', error);
      throw new InternalServerErrorException(
        'Failed to update inShowCase values.',
      );
    }
  }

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
            slug: await this.generateUniqueSlug(templateName),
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

  async saveProducts(products: any[]) {
    try {
      const regionalProducts = products
        .filter((product) => product.plan_type === 'REGIONAL')
        .map((product) => ({
          id: product.id,
          region: product.region || null,
          data_gb: product.data_gb,
          unlimited_data: product.unlimited_data,
          duration_days: product.duration_days,
          price: product.price,
          plan_type: product.plan_type,
          countries_enabled: product.countries_enabled || [],
        }));

      const localProducts = products
        .filter((product) => product.plan_type !== 'REGIONAL')
        .map((product) => ({
          id: product.id,
          country_iso2: product.country_iso2 || null,
          country_iso3: product.country_iso3 || null,
          country_name: product.country_name || null,
          data_gb: product.data_gb,
          unlimited_data: product.unlimited_data,
          duration_days: product.duration_days,
          price: product.price,
          plan_type: product.plan_type,
          countries_enabled: [],
        }));

      await this.databaseService.prisma.mayaProduct.createMany({
        data: [...regionalProducts, ...localProducts],
        skipDuplicates: true,
      });

      return 'Products saved successfully!';
    } catch (error) {
      console.error('Error saving products:', error);
      throw new Error('Failed to save products');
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

  async savePlanTypes(planTypesData: any[]) {
    const formattedPlanTypes = planTypesData.map((planType) => ({
      id: planType.id || undefined,
      uid: planType.uid || planType.id,
      name: planType.name,
      dataQuotaMb: planType.data_quota_mb,
      validityDays: planType.validity_days,
      countries: planType.countries_enabled,
      policyId: planType.policy_id,
      policyName: planType.policy_name,
      createdAt: planType.createdAt || new Date(),
      updatedAt: planType.updatedAt || new Date(),
    }));

    await this.databaseService.prisma.planType.createMany({
      data: formattedPlanTypes,
      skipDuplicates: true,
    });

    return 'Plan types saved successfully';
  }

  //@Cron(CronExpression.EVERY_MINUTE)
  async syncProductTemplates() {
    this.logger.log('Starting product template sync from the database...');

    try {
      const planTypes = await this.databaseService.prisma.planType.findMany();

      if (!planTypes || planTypes.length === 0) {
        throw new Error('No plan types found in the database');
      }

      const mayaProducts =
        await this.databaseService.prisma.mayaProduct.findMany();

      if (!mayaProducts || mayaProducts.length === 0) {
        throw new Error('No products found in the Maya product database');
      }

      for (const planType of planTypes) {
        try {
          this.logger.log(
            `Syncing plan type ID: ${planType.uid}, Name: ${planType.name}`,
          );

          const existingProduct = mayaProducts.find(
            (product) =>
              product.country_iso3 === planType.countries[0] &&
              product.data_gb === planType.dataQuotaMb / 1000 &&
              product.duration_days === planType.validityDays - 1,
          );

          if (!existingProduct) {
            this.logger.warn(
              `No matching product found for plan type ID: ${planType.uid}`,
            );
            continue;
          }

          const planTypeRecord =
            await this.databaseService.prisma.planType.findUnique({
              where: { uid: planType.uid },
            });

          if (!planTypeRecord) {
            this.logger.warn(
              `No matching planType record found for plan type UID: ${planType.uid}`,
            );
            continue;
          }

          const originalPrice = Number(existingProduct.price);
          const calculatedPrice = adjustPrice(originalPrice);

          await this.databaseService.prisma.productTemplate.upsert({
            where: {
              planTypeId: planTypeRecord.id,
            },
            update: {
              templateName: planType.name,
              region: existingProduct.country_iso2,
              validCountry: planType.countries,
              trafficPolicyId: planType.policyId,
              trafficPolicyName: planType.policyName,
              maxDataAllowance: planType.dataQuotaMb,
              validityDays: planType.validityDays,
              price: calculatedPrice,
              slug: await this.generateUniqueSlug(planType.name),
              templateGroup:
                existingProduct.plan_type === 'REGIONAL'
                  ? TemplateGroup.REGIONAL
                  : TemplateGroup.LOCAL,
            },
            create: {
              templateName: planType.name,
              region: existingProduct.country_iso2,
              validCountry: planType.countries,
              trafficPolicyId: planType.policyId,
              trafficPolicyName: planType.policyName,
              maxDataAllowance: planType.dataQuotaMb,
              validityDays: planType.validityDays,
              slug: await this.generateUniqueSlug(planType.name),
              price: calculatedPrice,
              planTypeId: planTypeRecord.id,
              primaryImageUrl:
                await this.s3Service.getRandomImageFromFolder(
                  'product/covers/',
                ),
              inShowCase: true,
              templateGroup:
                existingProduct.plan_type === 'REGIONAL'
                  ? TemplateGroup.REGIONAL
                  : TemplateGroup.LOCAL,
            },
          });

          this.logger.log(`Successfully synced plan type ID: ${planType.uid}`);
        } catch (error) {
          this.logger.error(
            `Failed to sync plan type ID: ${planType.uid}. Error: ${error.message}`,
            error.stack,
          );
        }
      }

      this.logger.log('Completed product template sync process.');
    } catch (error) {
      this.logger.error(
        `Error syncing product templates: ${error.message}`,
        error.stack,
      );
    }
  }

  async generateUniqueSlug(text: string): Promise<string> {
    const slug = this.slugify(text);
    let uniqueSlug = slug;
    let counter = 1;

    while (await this.slugExists(uniqueSlug)) {
      uniqueSlug = `${slug}-${counter}`;
      counter++;
    }

    return uniqueSlug;
  }

  private slugify(text: string): string {
    return text
      .toString()
      .toLowerCase()
      .trim()
      .replace(/[\s\W-]+/g, '-');
  }

  private async slugExists(slug: string): Promise<boolean> {
    const product =
      await this.databaseService.prisma.productTemplate.findUnique({
        where: { slug },
      });
    return !!product;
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
