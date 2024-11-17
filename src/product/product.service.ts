import {
  Injectable,
  HttpException,
  HttpStatus,
  InternalServerErrorException,
  NotFoundException,
  BadRequestException,
  OnModuleInit,
  Logger,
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
import { Cron, CronExpression } from '@nestjs/schedule';
import { getRandomInt, adjustPrice } from './utils/helper-functions';
import * as fs from 'fs';
import * as path from 'path';
import { Validity } from './dto/filter-products.dto';

@Injectable()
export class ProductService {
  private readonly profitMargin = 0.2;
  private readonly logger = new Logger(ProductService.name);
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly configService: ConfigService,
    private readonly redisService: RedisService,
    private readonly s3Service: S3Service,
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
    const { type, country, region, validity } = query;

    try {
      const whereConditions: Prisma.ProductTemplateWhereInput = {
        templateGroup:
          type === TemplateType.LOCAL
            ? TemplateGroup.LOCAL
            : TemplateGroup.REGIONAL,
      };

      // LOCAL planlar için
      if (type === TemplateType.LOCAL) {
        if (!country) {
          throw new BadRequestException('Country is required for local type');
        }
        whereConditions.validCountry = {
          equals: [country.toUpperCase()],
        };
      }

      // REGIONAL planlar için
      if (type === TemplateType.REGIONAL && region) {
        whereConditions.region = {
          equals: region.toLowerCase(), // region'ı lowercase olarak ara
        };
      }

      // Validity kontrolü
      if (validity) {
        const validityMap = {
          [Validity.FIVE_DAYS]: 6,
          [Validity.TEN_DAYS]: 11,
          [Validity.FIFTEEN_DAYS]: 16,
          [Validity.THIRTY_DAYS]: 31,
        };
        whereConditions.validityDays = validityMap[validity];
      }

      // Debug için log
      this.logger.log('Filter query:', {
        type,
        country,
        region: region?.toLowerCase(), // log'da da lowercase göster
        validity,
        whereConditions,
      });

      const products =
        await this.databaseService.prisma.productTemplate.findMany({
          where: whereConditions,
          orderBy: [
            {
              maxDataAllowance: 'asc',
            },
            {
              price: 'asc',
            },
          ],
        });

      if (!products || products.length === 0) {
        throw new NotFoundException('No products found for the query');
      }

      return products;
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }
      this.logger.error('Filter products error:', error);
      throw new InternalServerErrorException('Failed to filter products');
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

  @Cron(CronExpression.EVERY_HOUR)
  async syncProductTemplates() {
    this.logger.log('Starting product template sync...');

    try {
      const [planTypes, mayaProducts] = await Promise.all([
        this.databaseService.prisma.planType.findMany(),
        this.databaseService.prisma.mayaProduct.findMany(),
      ]);

      if (!planTypes.length || !mayaProducts.length) {
        throw new Error('No plan types or Maya products found');
      }

      const operations = planTypes
        .map((planType) => {
          try {
            const existingProduct = mayaProducts.find(
              (product) =>
                product.country_iso3 === planType.countries[0] &&
                product.data_gb === planType.dataQuotaMb / 1000 &&
                product.duration_days === planType.validityDays - 1,
            );

            if (!existingProduct) {
              return null;
            }

            const templateGroup =
              planType.countries.length > 1
                ? TemplateGroup.REGIONAL
                : TemplateGroup.LOCAL;

            let region: string;
            if (templateGroup === TemplateGroup.REGIONAL) {
              const templateNameLower = planType.name.toLowerCase();
              if (templateNameLower.includes('europe')) {
                region = 'europe';
              } else if (templateNameLower.includes('asia')) {
                region = 'asia';
              } else if (templateNameLower.includes('caribbean')) {
                region = 'caribbean';
              } else if (templateNameLower.includes('caucasus')) {
                region = 'caucasus';
              } else if (templateNameLower.includes('balkans')) {
                region = 'balkans';
              } else if (templateNameLower.includes('middle east')) {
                region = 'middle_east';
              } else if (templateNameLower.includes('oceania')) {
                region = 'oceania';
              } else if (templateNameLower.includes('latin america')) {
                region = 'latam';
              } else {
                // Eğer bölge adı template adından çıkarılamazsa log at
                region = existingProduct.country_iso2;
                this.logger.warn(
                  `Could not determine region from template name: ${planType.name}`,
                );
              }
            } else {
              // LOCAL planlar için ülke kodu
              region = existingProduct.country_iso2;
            }

            const originalPrice = Number(existingProduct.price);
            const calculatedPrice = adjustPrice(originalPrice);
            const slug = this.slugify(planType.name);

            return {
              where: {
                planTypeId: planType.id.toString(),
              },
              update: {
                templateName: planType.name,
                region,
                validCountry: planType.countries,
                trafficPolicyId: planType.policyId,
                trafficPolicyName: planType.policyName,
                maxDataAllowance: planType.dataQuotaMb,
                validityDays: planType.validityDays,
                price: calculatedPrice,
                slug,
                templateGroup,
              },
              create: {
                templateName: planType.name,
                region,
                validCountry: planType.countries,
                trafficPolicyId: planType.policyId,
                trafficPolicyName: planType.policyName,
                maxDataAllowance: planType.dataQuotaMb,
                validityDays: planType.validityDays,
                slug,
                price: calculatedPrice,
                planTypeId: planType.id.toString(),
                inShowCase: true,
                templateGroup,
              },
            };
          } catch (error) {
            this.logger.error(
              `Error preparing operation for plan type ${planType.uid}:`,
              error,
            );
            return null;
          }
        })
        .filter(Boolean);

      const CHUNK_SIZE = 50;
      let processed = 0;

      for (let i = 0; i < operations.length; i += CHUNK_SIZE) {
        const chunk = operations.slice(i, i + CHUNK_SIZE);

        await Promise.all(
          chunk.map((operation) =>
            this.databaseService.prisma.productTemplate.upsert(operation),
          ),
        );

        processed += chunk.length;
        this.logger.log(
          `Processed ${processed} of ${operations.length} templates`,
        );
      }

      this.logger.log('Completed product template sync process');
      return `Successfully synced ${processed} templates`;
    } catch (error) {
      this.logger.error(
        `Error syncing product templates: ${error.message}`,
        error.stack,
      );
      throw error;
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
