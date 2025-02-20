import {
  Injectable,
  HttpException,
  HttpStatus,
  InternalServerErrorException,
  NotFoundException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DatabaseService } from 'src/database/database.service';
import { CreateProductTemplateDTO } from './dto/create-product.dto';
import axios from 'axios';
import {
  MayaProduct,
  Prisma,
  ProductTemplate,
  TemplateGroup,
} from '@prisma/client';
import {
  regionDetails,
  RegionType,
  TemplateType,
} from './interfaces/filter-products.interface';
import { FilterProductDTO } from './dto/filter-products.dto';
import { RedisService } from '@app/common/redis/redis.service';
import { S3Service } from 'src/s3/s3.service';
import { Cron, CronExpression } from '@nestjs/schedule';
import { adjustPrice } from './utils/helper-functions';
import { Validity } from './dto/filter-products.dto';
import { countries, initializeCountries } from './utils/countries.util';
import { RedisPrefixEnum } from '@app/common/redis/enums/redis-prefix.enum';
import {
  FilterStepCounts,
  REGION_MAPPINGS,
  UnlimitedSyncRequest,
  UnlimitedSyncResult,
  UnlimitedSyncSummary,
} from './types/unlimited-sync.types';

const UNLIMITED_POLICIES = {
  LITE: {
    id: 31,
    name: '2GB per Day, then 1Mbps',
    dailyQuotaGB: 2,
  },
  STANDARD: {
    id: 23,
    name: '3GB per Day, then 1Mbps',
    dailyQuotaGB: 3,
  },
  MAX: {
    id: 22,
    name: '5GB per Day, then 1Mbps',
    dailyQuotaGB: 5,
  },
} as const;

export const REGION_CONFIG = {
  Europe: {
    name: 'Europe',
    standardizedName: 'europe',
    countries: [
      'AND',
      'AUT',
      'BEL',
      'BGR',
      'HRV',
      'CYP',
      'CZE',
      'DNK',
      'EST',
      'FRO',
      'FIN',
      'FRA',
      'DEU',
      'GRC',
      'HUN',
      'ISL',
      'IRL',
      'ITA',
      'LVA',
      'LIE',
      'LTU',
      'LUX',
      'MLT',
      'NLD',
      'NOR',
      'POL',
      'PRT',
      'ROU',
      'SMR',
      'SVK',
      'SVN',
      'ESP',
      'SWE',
      'CHE',
      'UKR',
    ],
  },
  Asia: {
    name: 'Asia',
    standardizedName: 'asia',
    countries: [
      'AUS',
      'CHN',
      'HKG',
      'IDN',
      'MAC',
      'MYS',
      'NZL',
      'PHL',
      'SGP',
      'TWN',
      'THA',
      'VNM',
    ],
  },
  'Middle East': {
    name: 'Middle East',
    standardizedName: 'middle_east',
    countries: ['EGY', 'IRQ', 'JOR', 'KWT', 'OMN', 'QAT', 'SAU', 'TUR'],
  },
  Caucasus: {
    name: 'Caucasus',
    standardizedName: 'caucasus',
    countries: ['ARM', 'AZE', 'GEO', 'KAZ', 'KGZ', 'UZB'],
  },
  Balkans: {
    name: 'Balkans',
    standardizedName: 'balkans',
    countries: ['ALB', 'BIH', 'BGR', 'HRV', 'GRC', 'XKX', 'MKD', 'MNE', 'SRB'],
  },
  'Latin America': {
    name: 'Latin America',
    standardizedName: 'latam',
    countries: [
      'ARG',
      'BOL',
      'ECU',
      'NIC',
      'SLV',
      'PAN',
      'BRA',
      'GTM',
      'PRY',
      'HND',
      'PER',
      'CRI',
      'MEX',
      'CHL',
      'COL',
      'URY',
      'USA',
      'CAN',
      'VEN',
    ],
  },
  Oceania: {
    name: 'Oceania',
    standardizedName: 'oceania',
    countries: ['AUS', 'NZL'],
  },
  Caribbean: {
    name: 'Caribbean',
    standardizedName: 'caribbean',
    countries: [
      'AIA',
      'ATG',
      'BHS',
      'BRB',
      'VGB',
      'CYM',
      'DMA',
      'DOM',
      'GRD',
      'JAM',
      'MSR',
      'PRI',
      'KNA',
      'LCA',
      'VCT',
      'TCA',
      'VIR',
      'CUW',
      'ANT',
      'SXM',
      'MAF',
      'BLM',
    ],
  },
} as const;

const UNLIMITED_VARIANTS = {
  LITE: {
    id: 31,
    name: '2GB per Day, then 1Mbps',
    dailyQuotaGB: 2,
    suffix: 'LITE',
  },
  STANDARD: {
    id: 23,
    name: '3GB per Day, then 1Mbps',
    dailyQuotaGB: 3,
    suffix: 'STANDARD',
  },
  MAX: {
    id: 22,
    name: '5GB per Day, then 1Mbps',
    dailyQuotaGB: 5,
    suffix: 'MAX',
  },
} as const;

const VALIDITY_OPTIONS = [
  { days: 5, validityDays: 6 },
  { days: 10, validityDays: 11 },
  { days: 15, validityDays: 16 },
  { days: 30, validityDays: 31 },
] as const;

export interface CountryOption {
  name: string;
  alpha2: string;
  alpha3: string;
}

export interface CountryWithPrice extends CountryOption {
  minPrice: number;
  planCount: number;
}

interface CreateMayaPlanTypeParams {
  name: string;
  dataQuotaMb: number;
  validityDays: number;
  countries: string[];
  policyId: number;
  policyName: string;
}

interface GetMayaProductParams {
  region: string;
  validityDays: number;
  countries: string[];
}

export interface ProductTemplateSummary {
  id: number;
  templateName: string;
  primaryImageUrl: string;
  price: number;
  validityDays: number;
  maxDataAllowance: number;
  slug: string;
}

interface LocalUnlimitedPlan {
  countryCode: string; // ISO3 (örn: "LVA")
  countryName: string; // Display name (örn: "Latvia")
  countryAlpha2: string; // ISO2 (örn: "LV")
}

@Injectable()
export class ProductService {
  private readonly logger = new Logger(ProductService.name);
  private readonly CACHE_TTL = 86400;
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly configService: ConfigService,
    private readonly redisService: RedisService,
    private readonly s3Service: S3Service,
  ) {
    initializeCountries();
  }

  private readonly CACHE_KEYS = {
    AVAILABLE_COUNTRIES: 'available',
    POPULAR_PRODUCTS: 'popular',
  } as const;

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

  async getAvailableCountries() {
    try {
      const startTime = performance.now();

      const cached = await this.redisService.get(
        RedisPrefixEnum.COUNTRIES,
        this.CACHE_KEYS.AVAILABLE_COUNTRIES,
      );
      if (cached) {
        this.logger.debug(`Cache hit in ${performance.now() - startTime}ms`);
        return JSON.parse(cached);
      }
      this.logger.debug(`Cache miss in ${performance.now() - startTime}ms`);

      const products =
        await this.databaseService.prisma.productTemplate.findMany({
          where: { templateGroup: 'LOCAL' },
          select: { validCountry: true },
          distinct: ['validCountry'],
        });

      const antillesGroup = ['CUW', 'ANT', 'SXM', 'MAF', 'BLM'];

      const uniqueCountries = new Set<string>();
      products.forEach((product) => {
        if (Array.isArray(product.validCountry)) {
          product.validCountry.forEach((country) => {
            if (antillesGroup.includes(country)) {
              uniqueCountries.add('ANT');
            } else {
              uniqueCountries.add(country);
            }
          });
        }
      });

      const countryDetails = await this.processCountryDetails(uniqueCountries);

      await this.redisService.set(
        RedisPrefixEnum.COUNTRIES,
        this.CACHE_KEYS.AVAILABLE_COUNTRIES,
        JSON.stringify(countryDetails),
        this.CACHE_TTL,
      );

      this.logger.debug(
        `Total operation took ${performance.now() - startTime}ms`,
      );
      return countryDetails;
    } catch (error) {
      this.logger.error('Error in getAvailableCountries:', {
        error: error.message,
        stack: error.stack,
      });
      throw new InternalServerErrorException(
        'Failed to fetch available countries',
      );
    }
  }

  private mapCountryCodesToDetails(countryCodes: string[]) {
    const specialCountries: Record<string, CountryOption> = {
      XKX: {
        name: 'Kosovo',
        alpha2: 'XK',
        alpha3: 'XKX',
      },
      ANT: {
        name: 'Netherlands Antilles',
        alpha2: 'AN',
        alpha3: 'ANT',
      },
    };

    return countryCodes
      .map((code) => {
        try {
          if (specialCountries[code]) {
            return specialCountries[code];
          }

          const alpha2 = countries.alpha3ToAlpha2(code);
          if (!alpha2) return null;

          const name = countries.getName(alpha2, 'en', { select: 'official' });
          if (!name) return null;

          return {
            name,
            alpha2,
            alpha3: code,
          };
        } catch (error) {
          this.logger.warn(`Error processing country code: ${code}`);
          return null;
        }
      })
      .filter((country): country is CountryOption => country !== null)
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  async getPopularCountries(limit: number = 6): Promise<CountryWithPrice[]> {
    try {
      const topQueriedCountries =
        await this.redisService.getTopQueriedCountries(limit);

      if (!topQueriedCountries || topQueriedCountries.length === 0) {
        const showcaseProducts =
          await this.databaseService.prisma.productTemplate.findMany({
            where: {
              AND: [
                { inShowCase: true },
                { templateGroup: TemplateGroup.LOCAL },
              ],
            },
            select: {
              validCountry: true,
              price: true,
            },
          });

        const countryPrices = showcaseProducts.reduce(
          (acc, product) => {
            product.validCountry.forEach((country) => {
              if (!acc[country] || product.price < acc[country].price) {
                acc[country] = {
                  price: product.price,
                  count: (acc[country]?.count || 0) + 1,
                };
              } else {
                acc[country].count = (acc[country].count || 0) + 1;
              }
            });
            return acc;
          },
          {} as Record<string, { price: number; count: number }>,
        );

        const uniqueCountries = [
          ...new Set(
            showcaseProducts.flatMap((product) => product.validCountry),
          ),
        ].slice(0, limit);

        return uniqueCountries
          .map((code) => {
            const countryDetails = this.mapCountryCodesToDetails([code])[0];
            return {
              ...countryDetails,
              minPrice: countryPrices[code]?.price,
              planCount: countryPrices[code]?.count,
            };
          })
          .filter((country): country is CountryWithPrice => country !== null)
          .sort((a, b) => a.name.localeCompare(b.name));
      }

      const countryDetails = await Promise.all(
        topQueriedCountries.map(async (code) => {
          const plans =
            await this.databaseService.prisma.productTemplate.findMany({
              where: {
                AND: [
                  { templateGroup: TemplateGroup.LOCAL },
                  { validCountry: { has: code } },
                  { inShowCase: true },
                ],
              },
              select: { price: true },
            });

          const countryInfo = this.mapCountryCodesToDetails([code])[0];
          if (!countryInfo) return null;

          return {
            ...countryInfo,
            minPrice:
              plans.length > 0
                ? Math.min(...plans.map((p) => p.price))
                : undefined,
            planCount: plans.length,
          };
        }),
      );

      return countryDetails
        .filter((country): country is CountryWithPrice => country !== null)
        .sort((a, b) => a.name.localeCompare(b.name));
    } catch (error) {
      this.logger.error('Error fetching popular countries:', error);
      throw new InternalServerErrorException(
        'Failed to fetch popular countries',
      );
    }
  }

  async invalidateCountriesCache(): Promise<void> {
    try {
      await this.redisService.delete(
        RedisPrefixEnum.COUNTRIES,
        this.CACHE_KEYS.AVAILABLE_COUNTRIES,
      );
      this.logger.log('Countries cache invalidated successfully');
    } catch (error) {
      this.logger.error('Failed to invalidate countries cache', error);
      throw error;
    }
  }

  async updateCountriesCache(): Promise<void> {
    try {
      const countries = await this.getAvailableCountries();
      await this.redisService.set(
        RedisPrefixEnum.COUNTRIES,
        this.CACHE_KEYS.AVAILABLE_COUNTRIES,
        JSON.stringify(countries),
        this.CACHE_TTL,
      );
      this.logger.log('Countries cache updated successfully');
    } catch (error) {
      this.logger.error('Failed to update countries cache', error);
      throw error;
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
          policyName: planTypeData.policy_name,
          uid: planTypeData.uid,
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
    const { type, country, region, validity, quota } = query;
    try {
      const whereConditions: Prisma.ProductTemplateWhereInput = {
        templateGroup:
          type === TemplateType.LOCAL
            ? TemplateGroup.LOCAL
            : TemplateGroup.REGIONAL,
      };

      if (type === TemplateType.LOCAL) {
        if (!country) {
          throw new BadRequestException('Country is required for local type');
        }

        const countryTemplateMapping = {
          CUW: 'Netherlands Antilles',
          ANT: 'Netherlands Antilles',
          SXM: 'Sint Maarten',
          MAF: 'Saint Martin',
          BLM: 'Saint Barthélemy',

          GGY: 'Guernsey',
          JEY: 'Jersey',
          IMN: 'Isle of Man',
          GBR: 'UK',

          PRI: 'Puerto Rico',
          VIR: 'U.S. Virgin Islands',
        };

        const countryCode = country.toUpperCase();
        const templateNamePattern = countryTemplateMapping[countryCode];

        if (!templateNamePattern) {
          whereConditions.validCountry = {
            equals: [countryCode],
          };
        } else {
          whereConditions.AND = [
            {
              validCountry: {
                has: countryCode,
              },
            },
            {
              templateName: {
                contains: templateNamePattern,
              },
            },
          ];
        }
      }

      if (type === TemplateType.REGIONAL && region) {
        whereConditions.region = region.toLowerCase();
      }

      if (validity) {
        const validityMap = {
          [Validity.FIVE_DAYS]: 6,
          [Validity.TEN_DAYS]: 11,
          [Validity.FIFTEEN_DAYS]: 16,
          [Validity.THIRTY_DAYS]: 31,
        };
        whereConditions.validityDays = validityMap[validity];
      }

      if (quota) {
        whereConditions.maxDataAllowance = {
          equals: quota,
        };
      }

      this.logger.log('Filter query:', {
        type,
        country,
        region: region?.toLowerCase(),
        validity,
        quota,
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

  @Cron(CronExpression.EVERY_DAY_AT_MIDNIGHT)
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

      const BATCH_SIZE = 20;
      const operations = [];

      for (let i = 0; i < planTypes.length; i += BATCH_SIZE) {
        const batch = planTypes.slice(i, i + BATCH_SIZE);

        const batchOperations = await Promise.all(
          batch.map(async (planType) => {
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
                  region = existingProduct.country_iso2;
                  this.logger.warn(
                    `Could not determine region from template name: ${planType.name}`,
                  );
                }
              } else {
                region = existingProduct.country_iso2;
              }

              const price = Number(existingProduct.price);
              const slug = this.slugify(planType.name);
              const randomImageUrl =
                await this.s3Service.getRandomImageFromFolder(
                  'product/covers/',
                );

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
                  price,
                  slug,
                  templateGroup,
                  primaryImageUrl: randomImageUrl,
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
                  price,
                  planTypeId: planType.id.toString(),
                  inShowCase: true,
                  templateGroup,
                  primaryImageUrl: randomImageUrl,
                },
              };
            } catch (error) {
              this.logger.error(
                `Error preparing operation for plan type ${planType.uid}:`,
                error,
              );
              return null;
            }
          }),
        );

        operations.push(...batchOperations.filter(Boolean));
        await new Promise((resolve) => setTimeout(resolve, 50));

        this.logger.log(
          `Prepared batch ${Math.floor(i / BATCH_SIZE) + 1} of ${Math.ceil(planTypes.length / BATCH_SIZE)}`,
        );
      }

      const CHUNK_SIZE = 3;
      let processed = 0;
      const failedOperations = [];

      for (let i = 0; i < operations.length; i += CHUNK_SIZE) {
        const chunk = operations.slice(i, i + CHUNK_SIZE);

        try {
          await this.databaseService.prisma.$connect();

          for (const operation of chunk) {
            try {
              await this.databaseService.prisma.productTemplate.upsert(
                operation,
              );
              processed++;

              this.logger.log(
                `Processed ${processed} of ${operations.length} templates`,
              );

              await new Promise((resolve) => setTimeout(resolve, 100));
            } catch (operationError) {
              this.logger.error(
                `Error processing single operation: ${operationError.message}`,
              );
              failedOperations.push(operation);
            }
          }

          await this.databaseService.prisma.$disconnect();
          await new Promise((resolve) => setTimeout(resolve, 500));
        } catch (chunkError) {
          this.logger.error(`Chunk processing error: ${chunkError.message}`);

          try {
            await this.databaseService.prisma.$disconnect();
            await new Promise((resolve) => setTimeout(resolve, 1000));
            await this.databaseService.prisma.$connect();
          } catch (reconnectError) {
            this.logger.error(`Reconnection failed: ${reconnectError.message}`);
          }

          failedOperations.push(...chunk);
        }
      }

      if (failedOperations.length > 0) {
        this.logger.log(
          `Retrying ${failedOperations.length} failed operations...`,
        );

        for (const operation of failedOperations) {
          try {
            await this.databaseService.prisma.$connect();
            await this.databaseService.prisma.productTemplate.upsert(operation);
            processed++;
            await this.databaseService.prisma.$disconnect();
            await new Promise((resolve) => setTimeout(resolve, 200));
          } catch (retryError) {
            this.logger.error(
              `Final retry failed for operation: ${retryError.message}`,
            );
          }
        }
      }

      this.logger.log('Completed product template sync process');
      return `Successfully synced ${processed} templates (${failedOperations.length} failed)`;
    } catch (error) {
      this.logger.error(
        `Error syncing product templates: ${error.message}`,
        error.stack,
      );
      throw error;
    } finally {
      try {
        await this.databaseService.prisma.$disconnect();
      } catch (disconnectError) {
        this.logger.error(
          `Error disconnecting from database: ${disconnectError.message}`,
        );
      }
    }
  }

  async resetAndSyncProductTemplates() {
    try {
      await this.databaseService.prisma.$transaction(async (prisma) => {
        await prisma.order.deleteMany({});
        console.log('All orders deleted');

        await prisma.productTemplate.deleteMany({});
        console.log('All product templates deleted');
      });

      console.log('Database cleaned, starting fresh sync...');

      return this.syncProductTemplates();
    } catch (error) {
      this.logger.error(
        `Error in reset and sync process: ${error.message}`,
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
        return this.databaseService.prisma.productTemplate.findMany({
          where: { inShowCase: true },
          take: limit,
          orderBy: { price: 'asc' },
        });
      }

      const productIds = topQueriedProductIds.map((id) => parseInt(id, 10));

      const products =
        await this.databaseService.prisma.productTemplate.findMany({
          where: {
            id: { in: productIds },
          },
        });

      if (products.length === 0) {
        return this.databaseService.prisma.productTemplate.findMany({
          where: { inShowCase: true },
          take: limit,
          orderBy: { price: 'asc' },
        });
      }

      const productsMap = new Map(products.map((p) => [p.id, p]));

      return productIds
        .map((id) => productsMap.get(id))
        .filter(
          (product): product is (typeof products)[0] => product !== undefined,
        );
    } catch (error) {
      this.logger.error('Error fetching popular products:', error);
      throw new InternalServerErrorException(
        'Failed to fetch popular products',
      );
    }
  }

  private async processCountryDetails(
    uniqueCountries: Set<string>,
  ): Promise<CountryOption[]> {
    const specialCountries: Record<string, CountryOption> = {
      XKX: {
        name: 'Kosovo',
        alpha2: 'XK',
        alpha3: 'XKX',
      },
      ANT: {
        name: 'Netherlands Antilles',
        alpha2: 'AN',
        alpha3: 'ANT',
      },
    };

    const antillesGroup = ['CUW', 'ANT', 'SXM', 'MAF', 'BLM'];

    const countryDetails = Array.from(uniqueCountries)
      .map((alpha3) => {
        try {
          if (specialCountries[alpha3]) {
            return specialCountries[alpha3];
          }

          if (antillesGroup.includes(alpha3)) {
            if (alpha3 === 'ANT') {
              return specialCountries['ANT'];
            }
            return null;
          }

          const alpha2 = countries.alpha3ToAlpha2(alpha3);
          if (!alpha2) return null;

          const name = countries.getName(alpha2, 'en', { select: 'official' });
          if (!name) return null;

          return {
            name,
            alpha2,
            alpha3,
          };
        } catch (error) {
          this.logger.warn(`Error processing country code: ${alpha3}`);
          return null;
        }
      })
      .filter((country): country is CountryOption => country !== null)
      .sort((a, b) => a.name.localeCompare(b.name));

    return countryDetails;
  }

  async getProductWithVariants(id: number) {
    const product =
      await this.databaseService.prisma.productTemplate.findUnique({
        where: { id },
      });

    if (!product) {
      throw new NotFoundException('Product not found');
    }

    const variants = await this.databaseService.prisma.productTemplate.findMany(
      {
        where: {
          AND: [
            {
              validCountry: {
                equals: product.validCountry,
              },
            },
            { templateGroup: product.templateGroup },
            { region: product.region },
            { inShowCase: true },
          ],
        },
        orderBy: [{ maxDataAllowance: 'asc' }, { validityDays: 'asc' }],
      },
    );

    const groupedVariants = this.groupVariants(variants);

    return {
      product,
      variants: groupedVariants,
    };
  }

  private groupVariants(variants: ProductTemplate[]) {
    const gbGroups = variants.reduce(
      (acc, variant) => {
        const gb = variant.maxDataAllowance / 1000;
        if (!acc[gb]) {
          acc[gb] = {
            gb,
            options: [],
          };
        }
        acc[gb].options.push({
          ...variant,
          gbAmount: gb,
        });
        return acc;
      },
      {} as Record<
        number,
        { gb: number; options: (ProductTemplate & { gbAmount: number })[] }
      >,
    );

    return Object.values(gbGroups).sort((a, b) => a.gb - b.gb);
  }

  async getSitemapData() {
    try {
      const localProducts =
        await this.databaseService.prisma.productTemplate.findMany({
          where: {
            templateGroup: TemplateGroup.LOCAL,
            inShowCase: true,
          },
          select: {
            id: true,
            slug: true,
            updatedAt: true,
          },
        });

      const regionalProducts =
        await this.databaseService.prisma.productTemplate.findMany({
          where: {
            templateGroup: TemplateGroup.REGIONAL,
            inShowCase: true,
          },
          select: {
            id: true,
            slug: true,
            updatedAt: true,
          },
        });

      return [...localProducts, ...regionalProducts];
    } catch (error) {
      this.logger.error('Error fetching sitemap data:', error);
      throw new InternalServerErrorException('Failed to fetch sitemap data');
    }
  }

  async getRegionDetails(regionCode: string) {
    try {
      const region = regionCode.toLowerCase();

      if (!Object.values(RegionType).includes(region as RegionType)) {
        throw new NotFoundException('Region not found');
      }

      await this.redisService.incrementRegionQueryCount(region);

      const plans = await this.databaseService.prisma.productTemplate.findMany({
        where: {
          AND: [
            { templateGroup: TemplateGroup.REGIONAL },
            { region },
            { inShowCase: true },
          ],
        },
        select: {
          id: true,
          templateName: true,
          validityDays: true,
          price: true,
          trafficPolicyName: true,
          primaryImageUrl: true,
          validCountry: true,
          maxDataAllowance: true,
        },
        orderBy: [
          { maxDataAllowance: 'asc' },
          { validityDays: 'asc' },
          { price: 'asc' },
        ],
      });

      const groupedPlans = plans.reduce(
        (acc, plan) => {
          const gb = plan.maxDataAllowance / 1000;
          if (!acc[gb]) {
            acc[gb] = {
              dataAmount: gb,
              plans: [],
            };
          }
          acc[gb].plans.push({
            id: plan.id,
            name: plan.templateName,
            validityDays: plan.validityDays,
            price: plan.price,
            trafficPolicyName: plan.trafficPolicyName,
            primaryImageUrl: plan.primaryImageUrl,
            validCountry: plan.validCountry,
          });
          return acc;
        },
        {} as Record<number, { dataAmount: number; plans: any[] }>,
      );

      return {
        region: {
          name: regionDetails[region as RegionType].name,
          code: region,
          description: regionDetails[region as RegionType].description,
        },
        planGroups: Object.values(groupedPlans).sort(
          (a, b) => a.dataAmount - b.dataAmount,
        ),
      };
    } catch (error) {
      this.logger.error('Error in getRegionDetails:', {
        error: error.message,
        regionCode,
        stack: error.stack,
      });
      if (error instanceof NotFoundException) {
        throw error;
      }
      throw new InternalServerErrorException(
        'Failed to retrieve region details and plans',
      );
    }
  }

  async getCountryDetails(countryCode: string) {
    try {
      const code = countryCode.toUpperCase();
      const countries = await this.getAvailableCountries();
      const country = countries.find(
        (c) => c.alpha2 === code || c.alpha3 === code,
      );

      if (!country) {
        throw new NotFoundException('Country not found');
      }

      await this.redisService.incrementCountryQueryCount(country.alpha3);
      this.logger.debug(
        `Incremented query count for country: ${country.alpha3}`,
      );

      const countryMapping: { [key: string]: string[] } = {
        ANT: ['CUW', 'ANT', 'SXM', 'MAF', 'BLM'],
        GBR: ['GBR', 'GGY', 'JEY', 'IMN'],
        USA: ['USA', 'PRI', 'VIR'],
      };

      const searchCountries = countryMapping[code] || [code];

      const plans = await this.databaseService.prisma.productTemplate.findMany({
        where: {
          AND: [
            { templateGroup: TemplateGroup.LOCAL },
            { validCountry: { hasSome: searchCountries } },
            { inShowCase: true },
          ],
        },
        select: {
          id: true,
          templateName: true,
          validityDays: true,
          price: true,
          trafficPolicyName: true,
          primaryImageUrl: true,
          validCountry: true,
          maxDataAllowance: true,
        },
        orderBy: [
          { maxDataAllowance: 'asc' },
          { validityDays: 'asc' },
          { price: 'asc' },
        ],
      });

      const groupedPlans = plans.reduce(
        (acc, plan) => {
          const gb = plan.maxDataAllowance / 1000;
          if (!acc[gb]) {
            acc[gb] = {
              dataAmount: gb,
              plans: [],
            };
          }
          acc[gb].plans.push({
            id: plan.id,
            name: plan.templateName,
            validityDays: plan.validityDays,
            price: plan.price,
            trafficPolicyName: plan.trafficPolicyName,
            primaryImageUrl: plan.primaryImageUrl,
            validCountry: plan.validCountry,
          });
          return acc;
        },
        {} as Record<number, { dataAmount: number; plans: any[] }>,
      );

      return {
        country,
        planGroups: Object.values(groupedPlans).sort(
          (a, b) => a.dataAmount - b.dataAmount,
        ),
      };
    } catch (error) {
      this.logger.error('Error in getCountryDetails:', {
        error: error.message,
        countryCode,
        stack: error.stack,
      });
      if (error instanceof NotFoundException) {
        throw error;
      }
      throw new InternalServerErrorException(
        'Failed to retrieve country details and plans',
      );
    }
  }

  async createUnlimitedVariants(countryCode: string, countryName: string) {
    const validityOptions = [
      { days: 5, validityDays: 6 },
      { days: 10, validityDays: 11 },
      { days: 15, validityDays: 16 },
      { days: 30, validityDays: 31 },
    ];

    const UNLIMITED_POLICIES = {
      LITE: {
        policyId: 31,
        dailyQuotaGB: 2,
        policyName: '2GB per Day, then 1Mbps',
      },
      STANDARD: {
        policyId: 23,
        dailyQuotaGB: 3,
        policyName: '3GB per Day, then 1Mbps',
      },
      MAX: {
        policyId: 22,
        dailyQuotaGB: 5,
        policyName: '5GB per Day, then 1Mbps',
      },
    } as const;

    const headers = {
      Authorization: this.configService.get<string>('MAYA_AUTH_TOKEN'),
      'Content-Type': 'application/json',
    };

    for (const [variant, policy] of Object.entries(UNLIMITED_POLICIES)) {
      for (const validity of validityOptions) {
        const dataQuotaMb = policy.dailyQuotaGB * 1000 * validity.days;
        const planTypeName = `${countryName} Unlimited ${variant} - ${validity.days} Days`;

        try {
          this.logger.log(`Creating plan type: ${planTypeName}`);

          const response = await axios.post(
            'https://api.maya.net/connectivity/v1/plan-type',
            {
              name: planTypeName,
              policy_id: policy.policyId,
              data_quota_mb: dataQuotaMb,
              validity_days: validity.validityDays,
              countries_enabled: [countryCode],
            },
            { headers },
          );

          if (response.status !== 201) {
            throw new Error(
              `Failed to create plan type in Maya: ${response.data.message}`,
            );
          }

          const planTypeData = response.data.plan_type;

          const newPlanType = await this.databaseService.prisma.planType.create(
            {
              data: {
                id: planTypeData.uid,
                name: planTypeData.name,
                dataQuotaMb: planTypeData.data_quota_mb,
                validityDays: planTypeData.validity_days,
                countries: [countryCode],
                policyId: policy.policyId,
                policyName: policy.policyName,
                uid: planTypeData.uid,
              },
            },
          );

          this.logger.log(
            `Successfully created plan type: ${planTypeName} with UID: ${planTypeData.uid}`,
          );
        } catch (error) {
          this.logger.error(`Failed to create plan type: ${planTypeName}`, {
            error: error.message,
            stack: error.stack,
            countryCode,
            variant,
            validity: validity.days,
          });
        }
      }
    }
  }

  async createMissingUnlimitedVariants(
    countryCode: string,
    countryName: string,
  ) {
    try {
      // Mevcut unlimited planları kontrol et
      const existingPlanTypes =
        await this.databaseService.prisma.planType.findMany({
          where: {
            AND: [
              { countries: { equals: [countryCode] } },
              {
                policyId: {
                  in: Object.values(UNLIMITED_POLICIES).map((p) => p.id),
                },
              },
            ],
          },
        });

      // Hangi policy'ler eksik belirle
      const existingPolicyIds = new Set(
        existingPlanTypes.map((p) => p.policyId),
      );
      const missingPolicies = Object.entries(UNLIMITED_POLICIES).filter(
        ([_, policy]) => !existingPolicyIds.has(policy.id),
      );

      if (missingPolicies.length === 0) {
        return {
          status: 'complete',
          message: `${countryName} has all unlimited variants`,
          existingPolicies: Array.from(existingPolicyIds)
            .map(
              (id) =>
                Object.entries(UNLIMITED_POLICIES).find(
                  ([_, p]) => p.id === id,
                )?.[0],
            )
            .filter(Boolean),
        };
      }

      const results = {
        created: [] as any[],
        failed: [] as any[],
      };

      // Her eksik policy için plan typeları oluştur
      for (const [variant, policy] of missingPolicies) {
        for (const validity of VALIDITY_OPTIONS) {
          const dataQuotaMb = policy.dailyQuotaGB * 1000 * validity.days;
          const planTypeName = `${countryName} Unlimited ${variant} - ${validity.days} Days`;

          try {
            this.logger.log(`Creating plan type: ${planTypeName}`);

            // Maya'da plan type oluştur
            const planTypeResponse = await axios.post(
              'https://api.maya.net/connectivity/v1/plan-type',
              {
                name: planTypeName,
                policy_id: policy.id,
                data_quota_mb: dataQuotaMb,
                validity_days: validity.validityDays,
                countries_enabled: [countryCode],
              },
              {
                headers: {
                  Authorization:
                    this.configService.get<string>('MAYA_AUTH_TOKEN'),
                  'Content-Type': 'application/json',
                },
              },
            );

            const planTypeData = planTypeResponse.data.plan_type;

            // DB'de plan type oluştur
            const newPlanType =
              await this.databaseService.prisma.planType.create({
                data: {
                  id: planTypeData.uid,
                  name: planTypeData.name,
                  dataQuotaMb: planTypeData.data_quota_mb,
                  validityDays: planTypeData.validity_days,
                  countries: [countryCode],
                  policyId: policy.id,
                  policyName: policy.name,
                  uid: planTypeData.uid,
                },
              });

            results.created.push({
              variant,
              validity: validity.days,
              planTypeId: newPlanType.id,
            });
          } catch (error) {
            this.logger.error(
              `Failed to create plan type: ${planTypeName}`,
              error,
            );

            results.failed.push({
              variant,
              validity: validity.days,
              error: error.message,
            });
          }

          // Rate limiting için kısa bekleme
          await new Promise((resolve) => setTimeout(resolve, 200));
        }
      }

      return {
        status: 'created',
        message: `Created missing unlimited variants for ${countryName}`,
        existingPolicies: Array.from(existingPolicyIds)
          .map(
            (id) =>
              Object.entries(UNLIMITED_POLICIES).find(
                ([_, p]) => p.id === id,
              )?.[0],
          )
          .filter(Boolean),
        createdCount: results.created.length,
        failedCount: results.failed.length,
        details: {
          created: results.created,
          failed: results.failed,
        },
      };
    } catch (error) {
      this.logger.error(`Failed to process country ${countryName}:`, error);
      throw error;
    }
  }

  private async createMayaPlanType(params: CreateMayaPlanTypeParams) {
    const response = await axios.post(
      'https://api.maya.net/connectivity/v1/plan-type',
      {
        name: params.name,
        data_quota_mb: params.dataQuotaMb,
        validity_days: params.validityDays,
        countries_enabled: params.countries,
        policy_id: params.policyId,
      },
      {
        headers: {
          Authorization: this.configService.get<string>('MAYA_AUTH_TOKEN'),
          'Content-Type': 'application/json',
        },
      },
    );

    if (response.status !== 201) {
      throw new Error(
        `Failed to create plan type in Maya: ${response.data.message}`,
      );
    }

    return response.data.plan_type;
  }

  private async getMayaProduct(
    params: GetMayaProductParams,
  ): Promise<MayaProduct | null> {
    const mayaProducts = await this.databaseService.prisma.mayaProduct.findMany(
      {
        where: {
          AND: [
            { duration_days: params.validityDays },
            { plan_type: 'REGIONAL' },
            { region: params.region },
          ],
        },
      },
    );

    return (
      mayaProducts.find((product) => {
        const productCountries = Array.isArray(product.countries_enabled)
          ? product.countries_enabled
          : JSON.parse(product.countries_enabled as string);

        return (
          JSON.stringify(productCountries.sort()) ===
          JSON.stringify(params.countries.sort())
        );
      }) || null
    );
  }

  async createOrUpdateUnlimitedPlans(regionKey: keyof typeof REGION_CONFIG) {
    const region = REGION_CONFIG[regionKey];
    const results = [];

    for (const validity of VALIDITY_OPTIONS) {
      for (const [variantKey, variant] of Object.entries(UNLIMITED_VARIANTS)) {
        // Plan Type adını bloğun dışında oluştur
        const planTypeName = `${region.name} Unlimited ${variant.suffix} - ${validity.days} Days`;

        try {
          // Data quota hesapla
          const dataQuotaMb = variant.dailyQuotaGB * 1000 * validity.days;

          // Maya'da plan type oluştur/güncelle
          const planTypeResponse = await this.createMayaPlanType({
            name: planTypeName,
            dataQuotaMb,
            validityDays: validity.validityDays,
            countries: [...region.countries],
            policyId: variant.id,
            policyName: variant.name,
          });

          // Maya'dan fiyat bilgisini al
          const mayaProduct = await this.getMayaProduct({
            region: region.name,
            validityDays: validity.days,
            countries: [...region.countries],
          });

          if (!mayaProduct) {
            throw new Error(`No Maya product found for ${planTypeName}`);
          }

          // Product Template oluştur/güncelle
          const template =
            await this.databaseService.prisma.productTemplate.upsert({
              where: {
                planTypeId: planTypeResponse.uid,
              },
              update: {
                templateName: planTypeName,
                region: region.standardizedName,
                validCountry: [...region.countries],
                trafficPolicyId: variant.id,
                trafficPolicyName: variant.name,
                maxDataAllowance: dataQuotaMb,
                validityDays: validity.validityDays,
                price: Number(mayaProduct.price) * 1.03,
                templateGroup: 'REGIONAL',
                primaryImageUrl:
                  await this.s3Service.getRandomImageFromFolder(
                    'product/covers/',
                  ),
                inShowCase: true,
              },
              create: {
                templateName: planTypeName,
                region: region.standardizedName,
                validCountry: [...region.countries],
                trafficPolicyId: variant.id,
                trafficPolicyName: variant.name,
                maxDataAllowance: dataQuotaMb,
                validityDays: validity.validityDays,
                price: Number(mayaProduct.price) * 1.03,
                slug: await this.generateUniqueSlug(planTypeName),
                planTypeId: planTypeResponse.uid,
                templateGroup: 'REGIONAL',
                primaryImageUrl:
                  await this.s3Service.getRandomImageFromFolder(
                    'product/covers/',
                  ),
                inShowCase: true,
              },
            });

          results.push({
            planTypeName,
            variant: variantKey,
            validity: validity.days,
            status: 'success',
            templateId: template.id,
          });
        } catch (error) {
          this.logger.error(
            `Failed to create/update plan: ${planTypeName}`,
            error,
          );
          results.push({
            planTypeName,
            variant: variantKey,
            validity: validity.days,
            status: 'failed',
            error: error.message,
          });
        }
      }
    }

    return results;
  }

  async createAllUnlimitedPlans() {
    const results = {};

    for (const regionKey of Object.keys(REGION_CONFIG)) {
      try {
        results[regionKey] = await this.createOrUpdateUnlimitedPlans(
          regionKey as keyof typeof REGION_CONFIG,
        );
      } catch (error) {
        this.logger.error(
          `Failed to create unlimited plans for ${regionKey}:`,
          error,
        );
        results[regionKey] = { error: error.message };
      }
    }

    return results;
  }

  async createLocalUnlimitedPlans(countryCode?: string) {
    try {
      const countries = await this.getAvailableCountries();
      let localPlans: LocalUnlimitedPlan[] = [];

      if (countryCode) {
        const country = countries.find(
          (c) => c.alpha3 === countryCode.toUpperCase(),
        );
        if (!country) {
          throw new NotFoundException(`Country not found: ${countryCode}`);
        }
        localPlans = [
          {
            countryCode: country.alpha3,
            countryName: country.name,
            countryAlpha2: country.alpha2,
          },
        ];
      } else {
        localPlans = countries.map((country) => ({
          countryCode: country.alpha3,
          countryName: country.name,
          countryAlpha2: country.alpha2,
        }));
      }

      const results = [];

      for (const plan of localPlans) {
        for (const validity of VALIDITY_OPTIONS) {
          for (const [variantKey, variant] of Object.entries(
            UNLIMITED_VARIANTS,
          )) {
            const planTypeName = `${plan.countryName} Unlimited ${variant.suffix} - ${validity.days} Days`;

            try {
              const dataQuotaMb = variant.dailyQuotaGB * 1000 * validity.days;

              // Maya'da plan type oluştur
              const mayaPlanType = await this.createMayaPlanType({
                name: planTypeName,
                dataQuotaMb,
                validityDays: validity.validityDays,
                countries: [plan.countryCode],
                policyId: variant.id,
                policyName: variant.name,
              });

              // Veritabanında PlanType oluştur
              const planType =
                await this.databaseService.prisma.planType.create({
                  data: {
                    id: mayaPlanType.uid,
                    name: planTypeName,
                    dataQuotaMb: dataQuotaMb,
                    validityDays: validity.validityDays,
                    countries: [plan.countryCode],
                    policyId: variant.id,
                    policyName: variant.name,
                    uid: mayaPlanType.uid,
                  },
                });

              // Maya'dan local product'ı al
              const mayaProduct =
                await this.databaseService.prisma.mayaProduct.findFirst({
                  where: {
                    AND: [
                      { duration_days: validity.days },
                      { plan_type: 'LOCAL' },
                      { country_iso3: plan.countryCode },
                      { unlimited_data: true }, // Bu kontrolü ekleyelim
                    ],
                  },
                  orderBy: {
                    price: 'desc', // En yüksek fiyatlı olanı alalım
                  },
                });

              if (!mayaProduct) {
                throw new Error(
                  `No Maya product found for ${plan.countryName}`,
                );
              }

              // Product Template oluştur/güncelle
              const template =
                await this.databaseService.prisma.productTemplate.upsert({
                  where: {
                    planTypeId: planType.id,
                  },
                  update: {
                    templateName: planTypeName,
                    region: plan.countryAlpha2,
                    validCountry: [plan.countryCode],
                    trafficPolicyId: variant.id,
                    trafficPolicyName: variant.name,
                    maxDataAllowance: dataQuotaMb,
                    validityDays: validity.validityDays,
                    price: Number(mayaProduct.price) * 1.03,
                    templateGroup: 'LOCAL',
                    primaryImageUrl:
                      await this.s3Service.getRandomImageFromFolder(
                        'product/covers/',
                      ),
                    inShowCase: true,
                  },
                  create: {
                    templateName: planTypeName,
                    region: plan.countryAlpha2,
                    validCountry: [plan.countryCode],
                    trafficPolicyId: variant.id,
                    trafficPolicyName: variant.name,
                    maxDataAllowance: dataQuotaMb,
                    validityDays: validity.validityDays,
                    price: Number(mayaProduct.price) * 1.03,
                    slug: await this.generateUniqueSlug(planTypeName),
                    planTypeId: planType.id,
                    templateGroup: 'LOCAL',
                    primaryImageUrl:
                      await this.s3Service.getRandomImageFromFolder(
                        'product/covers/',
                      ),
                    inShowCase: true,
                  },
                });

              results.push({
                country: plan.countryName,
                planTypeName,
                variant: variantKey,
                validity: validity.days,
                status: 'success',
                templateId: template.id,
                planTypeId: planType.id,
              });
            } catch (error) {
              this.logger.error(
                `Failed to create local plan for ${plan.countryName}:`,
                error,
              );
              results.push({
                country: plan.countryName,
                planTypeName,
                variant: variantKey,
                validity: validity.days,
                status: 'failed',
                error: error.message,
              });
            }
          }
        }
      }

      return results;
    } catch (error) {
      this.logger.error('Failed to create local unlimited plans:', error);
      throw new InternalServerErrorException(
        'Failed to create local unlimited plans: ' + error.message,
      );
    }
  }
}
