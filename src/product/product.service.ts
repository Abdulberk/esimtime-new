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
import * as XLSX from 'xlsx';
import {
  CountryMode,
  CreateMultiPlanDto,
  GroupType,
} from './dto/create-multi-plan.dto';
import { PriceAdjustmentStrategy } from './dto/price-adjustment-strategy.enum';
import {
  PolicyType,
  selectPolicyIdForDataSize,
  getPolicyDescription,
  getPolicyNameById,
} from './constants/traffic-policies.contants';
import { ApplyTemplateToCountriesDto, CountrySelectionMode, PlanPriceStrategy, PlanVariantTemplateDto } from './dto/variant-template.dto';
import { UpdateProductTemplateDto } from './dto/update-product.dto';

const AFRICA_COUNTRIES: string[] = [
  'DZA',
  'TCD',
  'COG',
  'AGO',
  'ZWE',
  'UGA',
  'TZA',
  'SSD',
  'SOM',
  'SLE',
  'SEN',
  'STP',
  'NGA',
  'NAM',
  'MUS',
  'MWI',
  'MDG',
  'LBY',
  'LSO',
  'KEN',
  'ERI',
  'GNQ',
  'DJI',
  'COD',
  'COM',
  'CAF',
];

const UNLIMITED_DAILY_QUOTA = {
  standard: 3,
  max: 5,
};

const VALIDITY_OFFSET: Record<number, number> = {
  5: 6, // 5 günlük => validityDays=6
  10: 11, // 10 günlük => 11
  15: 16, // 15 günlük => 16
  30: 31, // 30 günlük => 31
};

const UNLIMITED_POLICY_STANDARD = 23; // 3GB per day
const UNLIMITED_POLICY_MAX = 22; // 5GB per day

const DATA_POLICY_MAP: Record<number, number> = {
  1: 14, // 1GB => policyId=14 (Maximum Data 1GB)
  3: 12, // 3GB => policyId=12
  5: 11, // 5GB => policyId=11
  10: 9, // 10GB => policyId=9
  20: 7, // 20GB => policyId=7
  40: 1,
};

const REGION_DISPLAY_MAP: Record<string, string> = {
  Europe: 'Europe',
  Asia: 'Asia',
  'Middle East': 'Middle East',
  Latam: 'South America',
  Caribbean: 'Caribbean',
  Oceania: 'South Pacific',
  Balkans: 'Southern Europe',
  Caucasus: 'Caucasus',
  Africa: 'Africa',
};

const REGION_DB_MAP: Record<string, string> = {
  Europe: 'europe',
  Asia: 'asia',
  'Middle East': 'middle_east',
  Latam: 'latam',
  Caribbean: 'caribbean',
  Oceania: 'oceania',
  Balkans: 'balkans',
  Caucasus: 'caucasus',
  Africa: 'africa',
};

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

const UNLIMITED_POLICIES_NEW: Record<
  'standard' | 'max',
  { policyId: number; dailyQuotaGB: number }
> = {
  standard: { policyId: 23, dailyQuotaGB: 3 },
  max: { policyId: 22, dailyQuotaGB: 5 },
};

const DAY_ADJUSTMENT: Record<number, number> = {
  5: -1,
  10: 0,
  15: 1,
  30: 2,
};

const SIZE_COLUMNS: { sizeGB: number; header: string }[] = [
  { sizeGB: 1, header: '1 gb' },
  { sizeGB: 3, header: '3 gb' },
  { sizeGB: 5, header: '5 gb' },
  { sizeGB: 10, header: '10 gb' },
  { sizeGB: 20, header: '20 gb' },
  { sizeGB: 40, header: '40 gb' },
];

const UNLIMITED_LABELS: Record<string, string> = {
  LITE: 'GO',
  STANDARD: 'PLUS',
  MAX: 'PRO',
};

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
  Africa: {
    name: 'Africa',
    standardizedName: 'africa',
    countries: [
      'DZA',
      'TCD',
      'COG',
      'AGO',
      'ZWE',
      'UGA',
      'TZA',
      'SSD',
      'SOM',
      'SLE',
      'SEN',
      'STP',
      'NGA',
      'NAM',
      'MUS',
      'MWI',
      'MDG',
      'LBY',
      'LSO',
      'KEN',
      'ERI',
      'GNQ',
      'DJI',
      'COD',
      'COM',
      'CAF',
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

const VALIDITY_MAP = {
  5: 6,
  10: 11,
  15: 16,
  30: 31,
};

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

  // @Cron(CronExpression.EVERY_DAY_AT_MIDNIGHT)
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
        GBR: ['GBR'],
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

              const mayaProduct =
                await this.databaseService.prisma.mayaProduct.findFirst({
                  where: {
                    AND: [
                      { duration_days: validity.days },
                      { plan_type: 'LOCAL' },
                      { country_iso3: plan.countryCode },
                      { unlimited_data: true },
                    ],
                  },
                  orderBy: {
                    price: 'desc',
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

  public async updateProductPricesFromXlsx(
    filePath: string,
    testCountries: string[] = [],
  ): Promise<string> {
    try {
      // 1) XLSX dosyasını oku
      this.logger.log(`Reading XLSX from: ${filePath}`);
      const workbook = XLSX.readFile(filePath);
      const sheetName = workbook.SheetNames[0];
      const worksheet = workbook.Sheets[sheetName];

      // 2) Tüm satırları array olarak al
      const rows = XLSX.utils.sheet_to_json<any[]>(worksheet, { header: 1 });
      if (!rows || rows.length === 0) {
        this.logger.warn('XLSX dosyası boş veya okunamadı');
        return 'No data found in XLSX file';
      }

      // 3) İlk satır başlıklar (ör: [ 'Country', '1 Gb', '3 Gb', '5 Gb', ... ])
      const rawHeaders = rows[0] as string[];
      // Başlıkları trim + lowerCase yaparak normalize ediyoruz
      const headers = rawHeaders.map((h) => (h || '').trim().toLowerCase());
      this.logger.log(`Normalized Headers: ${JSON.stringify(headers)}`);

      // İlgili sütun index'lerini bul
      const countryIndex = headers.indexOf('country');
      const gb1Index = headers.indexOf('1 gb');
      const gb3Index = headers.indexOf('3 gb');
      const gb5Index = headers.indexOf('5 gb');
      const gb10Index = headers.indexOf('10 gb');
      const gb20Index = headers.indexOf('20 gb');
      const gb40Index = headers.indexOf('40 gb');

      // priceMap: { 'Afghanistan': { '1gb': number, '3gb': number, ... }, ... }
      const priceMap: Record<string, Record<string, number>> = {};

      // 4) Başlık satırı dışındaki satırları dolaş
      for (let i = 1; i < rows.length; i++) {
        const row = rows[i];
        if (!row || row.length === 0) continue;

        // Ülke adını alırken, o hücrede trim yapıyoruz
        const rawCountry = row[countryIndex];
        if (!rawCountry) continue;
        const countryName =
          typeof rawCountry === 'string'
            ? rawCountry.trim()
            : String(rawCountry);

        // Test modundaysak, sadece testCountries içinde yer alan ülkelere bakalım
        if (testCountries.length > 0 && !testCountries.includes(countryName)) {
          continue;
        }

        // Excel hücresini parse edecek yardımcı fonksiyon
        const parseCell = (val: any): number => {
          if (typeof val === 'number') return val;
          if (typeof val === 'string') {
            // "9,99" => "9.99"
            return parseFloat(val.replace(',', '.'));
          }
          return 0;
        };

        priceMap[countryName] = {
          '1gb': gb1Index >= 0 ? parseCell(row[gb1Index]) : 0,
          '3gb': gb3Index >= 0 ? parseCell(row[gb3Index]) : 0,
          '5gb': gb5Index >= 0 ? parseCell(row[gb5Index]) : 0,
          '10gb': gb10Index >= 0 ? parseCell(row[gb10Index]) : 0,
          '20gb': gb20Index >= 0 ? parseCell(row[gb20Index]) : 0,
          '40gb': gb40Index >= 0 ? parseCell(row[gb40Index]) : 0,
        };
      }

      // 5) Veritabanındaki ProductTemplate kayıtlarını al
      const templates =
        await this.databaseService.prisma.productTemplate.findMany();
      let updatedCount = 0;

      for (const template of templates) {
        // 5.1) Ürünün hangi ülkeye ait olduğunu bulalım
        const countryName = this.mapRegionToCountryName(
          template.region,
          template.validCountry,
        );
        if (!countryName) continue;

        // priceMap'te bu ülke var mı?
        const normalizedCountry = countryName.trim();
        if (!priceMap[normalizedCountry]) continue;

        // 5.2) maxDataAllowance -> 1gb/3gb/5gb/10gb/20gb/40gb
        let gbKey = '';
        switch (template.maxDataAllowance) {
          case 1000:
            gbKey = '1gb';
            break;
          case 3000:
            gbKey = '3gb';
            break;
          case 5000:
            gbKey = '5gb';
            break;
          case 10000:
            gbKey = '10gb';
            break;
          case 20000:
            gbKey = '20gb';
            break;
          case 40000:
            gbKey = '40gb';
            break;
          default:
            continue;
        }

        const baseline = priceMap[normalizedCountry][gbKey];
        if (!baseline || baseline <= 0) continue;

        // 5.3) validityDays => 5, 10, 15, 30 güne göre ±USD
        let adjustment = 0;
        if (template.validityDays === 6) {
          adjustment = -1; // 5 günlük
        } else if (template.validityDays === 11) {
          adjustment = 0; // 10 günlük
        } else if (template.validityDays === 16) {
          adjustment = +1; // 15 günlük
        } else if (template.validityDays === 31) {
          adjustment = +2; // 30 günlük
        } else {
          continue;
        }

        let newPrice = baseline + adjustment;

        // Sadece 1 GB dışındaki ürünler için ceil uygulayalım.
        if (gbKey !== '1gb') {
          newPrice = Math.ceil(newPrice);
        }

        // 5.4) Fiyatı güncelle
        await this.databaseService.prisma.productTemplate.update({
          where: { id: template.id },
          data: { price: newPrice },
        });

        updatedCount++;
      }

      return `Prices updated successfully! Total updated: ${updatedCount}`;
    } catch (error) {
      this.logger.error('Failed to update prices from XLSX', error);
      throw new InternalServerErrorException('Error updating product prices');
    }
  }

  private mapRegionToCountryName(
    region: string,
    validCountry: string[],
  ): string {
    // region parametresi alpha-2 formatında ise
    if (region) {
      const nameFromAlpha2 = countries.getName(region.toUpperCase(), 'en');
      if (nameFromAlpha2) {
        return nameFromAlpha2;
      }
    }

    // Eğer validCountry mevcutsa, örneğin ["{AFG}"] gibi
    if (validCountry && validCountry.length > 0) {
      const alpha3 = validCountry[0]
        .replace('{', '')
        .replace('}', '')
        .toUpperCase();
      const nameFromAlpha3 = countries.getName(alpha3, 'en');
      if (nameFromAlpha3) {
        return nameFromAlpha3;
      }
    }

    return '';
  }

  async deleteUnlimitedRecords(): Promise<string> {
    try {
      const result =
        await this.databaseService.prisma.productTemplate.deleteMany({
          where: {
            templateName: {
              contains: 'unlimited',
              mode: 'insensitive',
            },
          },
        });
      this.logger.log(`Deleted ${result.count} unlimited records.`);
      return `Deleted ${result.count} unlimited records successfully.`;
    } catch (error) {
      this.logger.error('Error deleting unlimited records:', error);
      throw new InternalServerErrorException(
        'Failed to delete unlimited records.',
      );
    }
  }

  public async createOrUpdateUnlimitedTemplatesFromCsv(
    filePath: string,
    testCountries: string[] = [],
  ): Promise<string> {
    try {
      this.logger.log(`Reading unlimited CSV from: ${filePath}`);
      const workbook = XLSX.readFile(filePath);
      const sheetName = workbook.SheetNames[0];
      const worksheet = workbook.Sheets[sheetName];
      const rows = XLSX.utils.sheet_to_json<any[]>(worksheet, { header: 1 });

      if (!rows || rows.length === 0) {
        this.logger.warn('CSV dosyası boş veya okunamadı');
        return 'No data found in CSV file';
      }

      const rawHeaders = rows[0] as string[];
      let headers = rawHeaders.map((h) => (h || '').trim().toLowerCase());
      headers = headers.map((h) => h.replace('standart', 'standard'));
      this.logger.log(`CSV Headers (normalized): ${JSON.stringify(headers)}`);

      const iso3Index = headers.indexOf('iso3');
      const iso2Index = headers.indexOf('iso2');
      const countryIndex = headers.indexOf('country');
      if (iso3Index === -1 || iso2Index === -1 || countryIndex === -1) {
        throw new Error('Missing required columns: iso3, iso2, country');
      }

      const testSet = new Set(testCountries.map((c) => c.trim().toLowerCase()));

      let createdCount = 0;
      let updatedCount = 0;
      let skippedCount = 0;

      for (let i = 1; i < rows.length; i++) {
        const row = rows[i];
        if (!row || row.length === 0) {
          this.logger.debug(`Row ${i} is empty, skipping...`);
          continue;
        }

        const iso3 = String(row[iso3Index] || '')
          .trim()
          .toUpperCase();
        const iso2 = String(row[iso2Index] || '')
          .trim()
          .toUpperCase();
        const countryName = String(row[countryIndex] || '')
          .trim()
          .toLowerCase();

        const csvCountryName = String(row[countryIndex] || '')
          .trim()
          .toLowerCase();
        if (!iso3 || !countryName) {
          this.logger.debug(
            `Row ${i} missing iso3 or country name, skipping...`,
          );
          continue;
        }

        if (testSet.size > 0 && !testSet.has(countryName)) {
          this.logger.debug(
            `Row ${i}: country '${countryName}' not in testCountries, skipping...`,
          );
          continue;
        }

        const properCountryName =
          countries.getName(iso3, 'en') || csvCountryName;
        this.logger.log(
          `Row ${i}: Processing country='${properCountryName}' (ISO3='${iso3}', ISO2='${iso2}')`,
        );

        for (const [variantKey, variantInfo] of Object.entries(
          UNLIMITED_POLICIES_NEW,
        )) {
          for (const dayOption of [5, 10, 15, 30]) {
            let expectedHeader = `unlimited ${variantKey.toLowerCase()} per day (${dayOption})`;
            expectedHeader = expectedHeader.trim().toLowerCase();
            this.logger.debug(
              `Row ${i}: Looking for column '${expectedHeader}'`,
            );

            const colIndex = headers.indexOf(expectedHeader);
            if (colIndex === -1) {
              this.logger.debug(
                `Row ${i}: Column '${expectedHeader}' not found => skipping variant=${variantKey}, day=${dayOption}`,
              );
              continue;
            }

            const dailyPriceRaw = row[colIndex];
            if (!dailyPriceRaw) {
              this.logger.debug(
                `Row ${i}: Value empty for column '${expectedHeader}' => skipping`,
              );
              continue;
            }
            const dailyPrice = parseFloat(
              String(dailyPriceRaw).replace(',', '.'),
            );
            if (isNaN(dailyPrice) || dailyPrice <= 0) {
              this.logger.debug(
                `Row ${i}: dailyPrice '${dailyPriceRaw}' invalid => skipping`,
              );
              continue;
            }

            const validityDays = VALIDITY_MAP[dayOption];
            const dataQuotaMb = variantInfo.dailyQuotaGB * dayOption * 1000;
            const policyId = variantInfo.policyId;

            this.logger.log(
              `Row ${i}: Searching planType => ISO3='${iso3}', policyId=${policyId}, validityDays=${validityDays}, dataQuotaMb=${dataQuotaMb}`,
            );

            const planTypeRecord =
              await this.databaseService.prisma.planType.findFirst({
                where: {
                  countries: { equals: [iso3] },
                  policyId,
                  validityDays,
                  dataQuotaMb,
                },
              });

            if (!planTypeRecord) {
              this.logger.warn(
                `Row ${i}: PlanType not found => ISO3='${iso3}', policyId=${policyId}, validityDays=${validityDays}, dataQuotaMb=${dataQuotaMb}`,
              );
              skippedCount++;
              continue;
            }

            const newTemplateName = `${properCountryName} Unlimited ${UNLIMITED_LABELS[variantKey]} - ${dayOption} Days`;

            const totalPrice = dailyPrice * dayOption;
            const templateGroup = 'LOCAL';
            const randomImageUrl =
              await this.s3Service.getRandomImageFromFolder('product/covers/');

            const existingTemplate =
              await this.databaseService.prisma.productTemplate.findUnique({
                where: { planTypeId: planTypeRecord.id },
              });

            if (!existingTemplate) {
              this.logger.log(
                `Row ${i}: Creating new productTemplate => planTypeId='${planTypeRecord.id}', totalPrice=${totalPrice.toFixed(2)}`,
              );
              const created =
                await this.databaseService.prisma.productTemplate.create({
                  data: {
                    planType: { connect: { id: planTypeRecord.id } },
                    templateName: newTemplateName,
                    region: iso2,
                    validCountry: [iso3],
                    trafficPolicyId: planTypeRecord.policyId,
                    trafficPolicyName: planTypeRecord.policyName,
                    maxDataAllowance: planTypeRecord.dataQuotaMb,
                    validityDays: planTypeRecord.validityDays,
                    price: totalPrice,
                    templateGroup: 'LOCAL',
                    inShowCase: true,
                    slug: await this.generateUniqueSlug(planTypeRecord.name),
                    primaryImageUrl: randomImageUrl,
                  },
                });
              this.logger.log(
                `Row ${i}: Created new productTemplate #${created.id} => price=${totalPrice.toFixed(2)}`,
              );
              createdCount++;
            } else {
              this.logger.log(
                `Row ${i}: Updating existing productTemplate #${existingTemplate.id} => newPrice=${totalPrice.toFixed(2)}`,
              );
              const updated =
                await this.databaseService.prisma.productTemplate.update({
                  where: { id: existingTemplate.id },
                  data: {
                    price: totalPrice,
                    primaryImageUrl: randomImageUrl,
                    templateName: newTemplateName,
                  },
                });
              this.logger.log(
                `Row ${i}: Updated productTemplate #${updated.id} => price=${totalPrice.toFixed(2)}`,
              );
              updatedCount++;
            }
          }
        }
      }

      return `Unlimited plan creation/update done. Created: ${createdCount}, Updated: ${updatedCount}, Skipped: ${skippedCount}`;
    } catch (error) {
      this.logger.error('Error creating/updating unlimited templates', error);
      throw new InternalServerErrorException(
        'Error creating/updating unlimited templates from CSV',
      );
    }
  }

  public async deleteUnlimitedLiteTemplates(): Promise<string> {
    try {
      const result =
        await this.databaseService.prisma.productTemplate.deleteMany({
          where: {
            AND: [
              { templateName: { contains: 'unlimited', mode: 'insensitive' } },
              { templateName: { contains: 'lite', mode: 'insensitive' } },
            ],
          },
        });
      this.logger.log(`Deleted ${result.count} unlimited LITE templates.`);
      return `Deleted ${result.count} unlimited LITE templates.`;
    } catch (error) {
      this.logger.error('Error deleting unlimited LITE templates', error);
      throw new InternalServerErrorException(
        'Error deleting unlimited LITE templates',
      );
    }
  }

  public async createOrUpdateRegionalPlansFromXlsx(
    filePath: string,
    testRegions: string[] = [],
  ): Promise<string> {
    try {
      this.logger.log(`Reading Regional XLSX from: ${filePath}`);
      const workbook = XLSX.readFile(filePath);
      const sheetName = workbook.SheetNames[0];
      const worksheet = workbook.Sheets[sheetName];
      const rows = XLSX.utils.sheet_to_json<any[]>(worksheet, { header: 1 });
      if (!rows || rows.length === 0) {
        this.logger.warn('XLSX file is empty or could not be read');
        return 'No data found in XLSX file';
      }

      // Normalize headers: trim, toLowerCase, replace "standart" with "standard"
      const rawHeaders = rows[0] as string[];
      let headers = rawHeaders.map((h) => (h || '').trim().toLowerCase());
      headers = headers.map((h) => h.replace('standart', 'standard'));
      this.logger.log(`Normalized Headers: ${JSON.stringify(headers)}`);

      // İlgili sütun index’leri
      const regionIndex = headers.indexOf('region');
      if (regionIndex === -1) {
        throw new Error(`'region' column not found in XLSX`);
      }

      // Kotalı plan sütunları
      const quotaColumns = SIZE_COLUMNS.map((sc) => ({
        sizeGB: sc.sizeGB,
        index: headers.indexOf(sc.header),
      }));

      // TestRegions dizesini normalize (lowercase)
      const testSet = new Set(testRegions.map((r) => r.trim().toLowerCase()));

      let createdCount = 0;
      let updatedCount = 0;
      let skippedCount = 0;

      // Döngü: her satır bir region içermeli
      for (let i = 1; i < rows.length; i++) {
        const row = rows[i];
        if (!row || row.length === 0) {
          this.logger.debug(`Row ${i} is empty, skipping...`);
          continue;
        }

        const rawRegion = row[regionIndex];
        if (!rawRegion) {
          this.logger.debug(`Row ${i}: Missing region value, skipping...`);
          continue;
        }
        const regionStr = String(rawRegion).trim();

        let searchRegion = regionStr;
        if (regionStr.toLowerCase() === 'latam') {
          searchRegion = 'Latin America';
        }

        if (testSet.size > 0 && !testSet.has(regionStr.toLowerCase())) {
          this.logger.debug(
            `Row ${i}: region='${regionStr}' not in test list, skipping...`,
          );
          continue;
        }

        // DB region ve display adlarını ayarla
        const dbRegion = REGION_DB_MAP[regionStr] || regionStr.toLowerCase();
        const displayRegion = REGION_DISPLAY_MAP[regionStr] || regionStr;

        this.logger.log(
          `Row ${i}: Processing region='${regionStr}' => dbRegion='${dbRegion}', display='${displayRegion}'`,
        );

        for (const quota of quotaColumns) {
          if (quota.index === -1) {
            this.logger.debug(
              `Row ${i}: Quota column for ${quota.sizeGB}GB not found, skipping...`,
            );
            continue;
          }
          const rawPrice = row[quota.index];
          if (!rawPrice) {
            this.logger.debug(
              `Row ${i}: No value for ${quota.sizeGB}GB column, skipping...`,
            );
            continue;
          }
          const baseline = parseFloat(String(rawPrice).replace(',', '.'));
          if (isNaN(baseline) || baseline <= 0) {
            this.logger.debug(
              `Row ${i}: Invalid baseline price for ${quota.sizeGB}GB, skipping...`,
            );
            continue;
          }
          // Her varyant için: 5, 10, 15, 30 gün
          for (const dayOption of [5, 10, 15, 30]) {
            const validityDays = VALIDITY_OFFSET[dayOption];
            if (!validityDays) continue;
            const adjustment = DAY_ADJUSTMENT[dayOption];
            const finalPrice = baseline + adjustment;
            const policyId = DATA_POLICY_MAP[quota.sizeGB];
            if (!policyId) {
              this.logger.warn(
                `Row ${i}: No policyId for ${quota.sizeGB}GB, skipping...`,
              );
              skippedCount++;
              continue;
            }
            const dataQuotaMb = quota.sizeGB * 1000;

            const regionCountries =
              regionStr.toLowerCase() === 'africa'
                ? REGION_CONFIG['Africa'].countries // Örneğin: ["DZA", "TCD", ...]
                : undefined;
            const planTypeRecord =
              await this.databaseService.prisma.planType.findFirst({
                where: {
                  policyId,
                  validityDays,
                  dataQuotaMb,
                  ...(regionCountries
                    ? { countries: { equals: [...regionCountries] } } // readonly diziyi spread operatörüyle kopyalıyoruz
                    : {
                        name: { contains: searchRegion, mode: 'insensitive' },
                      }),
                },
              });

            if (!planTypeRecord) {
              this.logger.warn(
                `Row ${i}: No planType found for region='${regionStr}', ${quota.sizeGB}GB, validityDays=${validityDays}, policyId=${policyId}`,
              );
              skippedCount++;
              continue;
            }
            // Oluşturulacak templateName: "DisplayRegion [quota]GB - [dayOption] Days"
            const newTemplateName = `${displayRegion} ${quota.sizeGB}GB - ${dayOption} Days`;

            // Upsert ProductTemplate (kotalı)
            const randomImageUrl =
              await this.s3Service.getRandomImageFromFolder('product/covers/');
            const existingTemplate =
              await this.databaseService.prisma.productTemplate.findUnique({
                where: { planTypeId: planTypeRecord.id },
              });
            if (!existingTemplate) {
              const created =
                await this.databaseService.prisma.productTemplate.create({
                  data: {
                    planType: { connect: { id: planTypeRecord.id } },
                    templateName: newTemplateName,
                    region: dbRegion,
                    validCountry: planTypeRecord.countries,
                    trafficPolicyId: planTypeRecord.policyId,
                    trafficPolicyName: planTypeRecord.policyName,
                    maxDataAllowance: planTypeRecord.dataQuotaMb,
                    validityDays: planTypeRecord.validityDays,
                    price: finalPrice,
                    templateGroup: 'REGIONAL',
                    inShowCase: true,
                    slug: await this.generateUniqueSlug(newTemplateName),
                    primaryImageUrl: randomImageUrl,
                  },
                });
              this.logger.log(
                `Row ${i}: Created productTemplate #${created.id} => ${newTemplateName}, price=${finalPrice.toFixed(2)}`,
              );
              createdCount++;
            } else {
              const updated =
                await this.databaseService.prisma.productTemplate.update({
                  where: { id: existingTemplate.id },
                  data: {
                    templateName: newTemplateName,
                    region: dbRegion,
                    price: finalPrice,
                    primaryImageUrl: randomImageUrl,
                  },
                });
              this.logger.log(
                `Row ${i}: Updated productTemplate #${updated.id} => ${newTemplateName}, price=${finalPrice.toFixed(2)}`,
              );
              updatedCount++;
            }
          }
        }

        // ––– B) Unlimited planlar ––– (yalnızca STANDARD ve MAX)
        for (const unlimitedVariant of ['standard', 'max'] as const) {
          for (const dayOption of [5, 10, 15, 30]) {
            // Beklenen sütun adı: örn. "unlimited standard per day (5)"
            let expectedHeader = `unlimited ${unlimitedVariant} per day (${dayOption})`;
            expectedHeader = expectedHeader.trim().toLowerCase();
            this.logger.debug(
              `Row ${i}: Looking for column '${expectedHeader}'`,
            );
            const colIndex = headers.indexOf(expectedHeader);
            if (colIndex === -1) {
              this.logger.debug(
                `Row ${i}: Column '${expectedHeader}' not found => skipping unlimited variant ${unlimitedVariant.toUpperCase()}, ${dayOption} Days`,
              );
              continue;
            }
            const rawUnlimitedPrice = row[colIndex];
            if (!rawUnlimitedPrice) {
              this.logger.debug(
                `Row ${i}: No value for column '${expectedHeader}', skipping...`,
              );
              continue;
            }
            const dailyPrice = parseFloat(
              String(rawUnlimitedPrice).replace(',', '.'),
            );
            if (isNaN(dailyPrice) || dailyPrice <= 0) {
              this.logger.debug(
                `Row ${i}: Invalid unlimited daily price '${rawUnlimitedPrice}' in column '${expectedHeader}', skipping...`,
              );
              continue;
            }
            const totalPrice = dailyPrice * dayOption;
            const validityDays = VALIDITY_OFFSET[dayOption];
            if (!validityDays) continue;
            const policyId =
              unlimitedVariant === 'standard'
                ? UNLIMITED_POLICIES_NEW.standard.policyId
                : UNLIMITED_POLICIES_NEW.max.policyId;
            const dailyQuotaGB =
              unlimitedVariant === 'standard'
                ? UNLIMITED_DAILY_QUOTA['standard']
                : UNLIMITED_DAILY_QUOTA['max'];
            const dataQuotaMb = dailyQuotaGB * dayOption * 1000;
            // Sorgu: PlanType ararken adında region (orijinal Excel row'daki) bulunmalı
            const planTypeRecordUnlimited =
              await this.databaseService.prisma.planType.findFirst({
                where: {
                  policyId,
                  validityDays,
                  dataQuotaMb,
                  name: { contains: regionStr, mode: 'insensitive' },
                },
              });
            if (!planTypeRecordUnlimited) {
              this.logger.warn(
                `Row ${i}: No planType found for unlimited ${unlimitedVariant.toUpperCase()} in region='${regionStr}', day=${dayOption}, dataQuotaMb=${dataQuotaMb}`,
              );
              skippedCount++;
              continue;
            }
            // TemplateName: "[DisplayRegion] Unlimited [Label] - [dayOption] Days"
            const variantLabel =
              unlimitedVariant === 'standard' ? 'PLUS' : 'PRO';
            const newTemplateNameUnlimited = `${displayRegion} Unlimited ${variantLabel} - ${dayOption} Days`;

            const randomImageUrl =
              await this.s3Service.getRandomImageFromFolder('product/covers/');
            const existingTemplateUnlimited =
              await this.databaseService.prisma.productTemplate.findUnique({
                where: { planTypeId: planTypeRecordUnlimited.id },
              });
            if (!existingTemplateUnlimited) {
              const created =
                await this.databaseService.prisma.productTemplate.create({
                  data: {
                    planType: { connect: { id: planTypeRecordUnlimited.id } },
                    templateName: newTemplateNameUnlimited,
                    region: dbRegion,
                    validCountry: planTypeRecordUnlimited.countries,
                    trafficPolicyId: planTypeRecordUnlimited.policyId,
                    trafficPolicyName: planTypeRecordUnlimited.policyName,
                    maxDataAllowance: planTypeRecordUnlimited.dataQuotaMb,
                    validityDays: planTypeRecordUnlimited.validityDays,
                    price: totalPrice,
                    templateGroup: 'REGIONAL',
                    inShowCase: true,
                    slug: await this.generateUniqueSlug(
                      newTemplateNameUnlimited,
                    ),
                    primaryImageUrl: randomImageUrl,
                  },
                });
              this.logger.log(
                `Row ${i}: Created unlimited productTemplate #${created.id} => ${newTemplateNameUnlimited}, price=${totalPrice.toFixed(2)}`,
              );
              createdCount++;
            } else {
              const updated =
                await this.databaseService.prisma.productTemplate.update({
                  where: { id: existingTemplateUnlimited.id },
                  data: {
                    templateName: newTemplateNameUnlimited,
                    region: dbRegion,
                    price: totalPrice,
                    primaryImageUrl: randomImageUrl,
                  },
                });
              this.logger.log(
                `Row ${i}: Updated unlimited productTemplate #${updated.id} => ${newTemplateNameUnlimited}, price=${totalPrice.toFixed(2)}`,
              );
              updatedCount++;
            }
          }
        }
      }

      return `Regional plan creation/update done. Created: ${createdCount}, Updated: ${updatedCount}, Skipped: ${skippedCount}`;
    } catch (error) {
      this.logger.error(
        'Error creating/updating regional plans from XLSX',
        error,
      );
      throw new InternalServerErrorException(
        'Error creating/updating regional plans from XLSX',
      );
    }
  }

  public async deleteRegionalTemplates(): Promise<string> {
    try {
      const deleteResult =
        await this.databaseService.prisma.productTemplate.deleteMany({
          where: {
            templateGroup: 'REGIONAL',
            region: {
              in: [
                'middle_east',
                'asia',
                'europe',
                'balkans',
                'caucasus',
                'latam',
                'caribbean',
                'oceania',
              ],
            },
          },
        });
      return `Deleted ${deleteResult.count} regional productTemplate records.`;
    } catch (error) {
      this.logger.error('Error deleting regional templates', error);
      throw new InternalServerErrorException(
        'Error deleting regional templates',
      );
    }
  }

  async createAfricaPlanVariants(): Promise<string> {
    const africaVariants = [
      { sizeGB: 1, policyId: 14, name: 'Africa 1GB' },
      { sizeGB: 3, policyId: 12, name: 'Africa 3GB' },
      { sizeGB: 5, policyId: 11, name: 'Africa 5GB' },
      { sizeGB: 10, policyId: 9, name: 'Africa 10GB' },
      { sizeGB: 20, policyId: 7, name: 'Africa 20GB' },
    ];

    let createdCount = 0;

    for (const variant of africaVariants) {
      for (const validity of VALIDITY_OPTIONS) {
        const planTypeName = `${variant.name} - ${validity.days} Days`;

        try {
          this.logger.log(`Creating Maya plan type: ${planTypeName}`);

          const dataQuotaMb = variant.sizeGB * 1000;

          const response = await axios.post(
            'https://api.maya.net/connectivity/v1/plan-type',
            {
              name: planTypeName,
              data_quota_mb: dataQuotaMb,
              validity_days: validity.validityDays,
              countries_enabled: AFRICA_COUNTRIES,
              policy_id: variant.policyId,
            },
            {
              headers: {
                Authorization:
                  this.configService.get<string>('MAYA_AUTH_TOKEN'),
                'Content-Type': 'application/json',
              },
            },
          );

          if (response.status !== 201) {
            this.logger.warn(
              `Maya API creation failed for ${planTypeName}: ${response.data.message}`,
            );
            continue;
          }

          const planTypeData = response.data.plan_type;
          this.logger.log(
            `Maya returned plan type: ${JSON.stringify(planTypeData)}`,
          );

          // DB'de aynı UID'ye sahip kayıt varsa tekrar eklemeyelim
          const existing =
            await this.databaseService.prisma.planType.findUnique({
              where: { id: planTypeData.uid },
            });
          if (!existing) {
            await this.databaseService.prisma.planType.create({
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
            this.logger.log(
              `Created Africa plan type in DB: ${planTypeData.name}`,
            );
            createdCount++;
          } else {
            this.logger.log(
              `Plan type ${planTypeData.name} already exists in DB.`,
            );
          }
        } catch (error) {
          this.logger.error(
            `Error creating Africa plan type for ${planTypeName}`,
            error,
          );
        }
      }
    }

    return `Created ${createdCount} Africa plan type(s) from Maya.`;
  }

  async syncAfricaPlanTypesFromMaya(): Promise<string> {
    const africaPlanTypeUIDs: string[] = [
      'tWU8mJqxmi19', // Africa 1GB - 5 Days
      'xp4pRwFzwqjq', // Africa 1GB - 10 Days
      'zWkPuSt7FwqO', // Africa 1GB - 15 Days
      'mXg40udKa7V8', // Africa 1GB - 30 Days
      'wCZohsbaj9kI', // Africa 3GB - 5 Days
      '0p6NBKmjAwW4', // Africa 3GB - 10 Days
      'YYfMNthQQJxv', // Africa 3GB - 15 Days
      'Vd4zwPw65NNZ', // Africa 3GB - 30 Days
      'vOTBuFbwJ1vP', // Africa 5GB - 5 Days
      'QUWECxlL3TYH', // Africa 5GB - 10 Days
      'jeX19oDUJOlh', // Africa 5GB - 15 Days
      'DOFrV7sId74x', // Africa 5GB - 30 Days
      'J5U8pDdsaHtW', // Africa 10GB - 5 Days
      'yneQMjVvKmCz', // Africa 10GB - 10 Days
      'zOivPgMdEhS3', // Africa 10GB - 15 Days
      'Yq8y0TjxtQnn', // Africa 10GB - 30 Days
      'Zw4oEY2ScwOM', // Africa 20GB - 5 Days
      'HKkkPqy8mtZv', // Africa 20GB - 10 Days
      'j3vjCaMduBuf', // Africa 20GB - 15 Days
      'tXSoche6iESU', // Africa 20GB - 30 Days
    ];

    let syncedCount = 0;

    for (const uid of africaPlanTypeUIDs) {
      try {
        this.logger.log(`Fetching Africa plan type with UID: ${uid}`);
        const response = await axios.get(
          `https://api.maya.net/connectivity/v1/plan-type/${uid}`,
          {
            headers: {
              Authorization: this.configService.get<string>('MAYA_AUTH_TOKEN'),
            },
          },
        );

        if (response.status === 200 && response.data.plan_type) {
          const planTypeData = response.data.plan_type;

          await this.databaseService.prisma.planType.upsert({
            where: { id: planTypeData.uid },
            update: {
              name: planTypeData.name,
              dataQuotaMb: planTypeData.data_quota_mb,
              validityDays: planTypeData.validity_days,
              countries: planTypeData.countries_enabled,
              policyId: planTypeData.policy_id,
              policyName: planTypeData.policy_name,
              uid: planTypeData.uid,
            },
            create: {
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
          this.logger.log(`Synced Africa plan type: ${planTypeData.name}`);
          syncedCount++;
        } else {
          this.logger.warn(`No plan_type data returned for UID: ${uid}`);
        }
      } catch (error) {
        this.logger.error(
          `Error syncing Africa plan type with UID ${uid}: ${error.message}`,
          error.stack,
        );
      }
    }

    return `Synced ${syncedCount} Africa plan type(s) from Maya.`;
  }

  async getAllPlanTypes(options: {
    page: number;
    limit: number;
    sortBy: string;
    sortDirection: 'asc' | 'desc';
    search?: string;
  }): Promise<{ data: any[]; meta: any }> {
    try {
      const { page, limit, sortBy, sortDirection, search } = options;

      const where: Prisma.PlanTypeWhereInput = {};
      if (search) {
        where.OR = [
          { name: { contains: search, mode: 'insensitive' } },
          { policyName: { contains: search, mode: 'insensitive' } },
        ];
      }

      const total = await this.databaseService.prisma.planType.count({ where });
      const planTypes = await this.databaseService.prisma.planType.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { [sortBy]: sortDirection },
      });

      return {
        data: planTypes,
        meta: {
          total,
          page,
          limit,
          lastPage: Math.ceil(total / limit),
        },
      };
    } catch (error) {
      this.logger.error('Error fetching plan types:', error);
      throw new InternalServerErrorException('Failed to fetch plan types');
    }
  }

  async getActivePlanTypes(
    page: number,
    limit: number,
  ): Promise<{ data: any[]; meta: any }> {
    try {
      // Aktif olarak kullanılan plan tiplerini bul (en az bir esime tanımlanmış)
      const activePlanTypeIds = await this.databaseService.prisma.plan.findMany(
        {
          select: {
            planTypeId: true,
          },
          distinct: ['planTypeId'],
        },
      );

      const planTypeIds = activePlanTypeIds.map((item) => item.planTypeId);

      const total = await this.databaseService.prisma.planType.count({
        where: {
          id: { in: planTypeIds },
        },
      });

      const planTypes = await this.databaseService.prisma.planType.findMany({
        where: {
          id: { in: planTypeIds },
        },
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          _count: {
            select: { plans: true },
          },
        },
      });

      // Aktif plan tipleri için kullanım istatistikleri ekle
      const enrichedPlanTypes = await Promise.all(
        planTypes.map(async (planType) => {
          return {
            ...planType,
            usageCount: planType._count.plans,
          };
        }),
      );

      return {
        data: enrichedPlanTypes,
        meta: {
          total,
          page,
          limit,
          lastPage: Math.ceil(total / limit),
        },
      };
    } catch (error) {
      this.logger.error('Error fetching active plan types:', error);
      throw new InternalServerErrorException(
        'Failed to fetch active plan types',
      );
    }
  }

  /**
   * Çoklu plan ve varyantlar oluşturma
   * Bu metot, birden fazla ülke, veri boyutu ve süre varyantı için planlar oluşturur
   */
  async createMultiplePlans(
    dto: CreateMultiPlanDto,
  ): Promise<{ success: boolean; createdPlans: number; details: any[] }> {
    const details = [];
    let createdCount = 0;

    try {
      // Seçilen ülkeler
      let countries: string[] = [];
      if (dto.countryMode === CountryMode.SPECIFIC) {
        countries = dto.countries || [];
      } else {
        // Tüm ülkeleri getir
        const allCountries = await this.getAvailableCountries();
        countries = allCountries.map((c) => c.alpha3);
      }

      // Grup oluştur veya mevcut grubu kullan
      let groupId = dto.groupId;
      if (
        !groupId &&
        dto.newGroup &&
        (dto.groupType === GroupType.GROUP || dto.groupType === GroupType.BOTH)
      ) {
        try {
          const newGroup =
            await this.databaseService.prisma.productGroup.create({
              data: {
                name: dto.newGroup.name,
                description: dto.newGroup.description || '',
                isRegional: false,
              },
            });
          groupId = newGroup.id;
          this.logger.log(
            `Created new product group: ${newGroup.name} (ID: ${newGroup.id})`,
          );
        } catch (error) {
          this.logger.error('Failed to create product group:', error);
        }
      }

      // Veri boyutu varyantları - varsayılan olarak DTO'dan veya tek 1GB
      const dataVariants = dto.dataVariants || [1];

      // Her ülke için döngü
      for (const country of countries) {
        // Her veri boyutu (GB) için döngü
        for (const dataSizeGB of dataVariants) {
          // GB çarpanı (varsayılan olarak GB boyutunun kendisi)
          const gbMultiplier =
            dto.gbPriceMultipliers?.[dataSizeGB.toString()] || dataSizeGB;

          // Veri boyutuna göre ayarlanmış baz fiyat
          const sizeAdjustedBasePrice = dto.basePrice * gbMultiplier;

          // MB cinsinden veri kotası
          const dataQuotaMb = dataSizeGB * 1000;

          // Veri boyutuna göre doğru policy ID'yi seç
          // GÜNCELLEME: PolicyType kullanımı
          const policyId = this.getPolicyIdForDataSize(
            dataSizeGB,
            dto.policyType,
          );

          // GÜNCELLEME: Policy adını ve açıklamasını al
          const policyName = getPolicyNameById(policyId);
          const policyDescription = getPolicyDescription(policyId);

          this.logger.log(
            `Selected policy ${policyName} (${policyId}): ${policyDescription} for ${dataSizeGB}GB`,
          );

          // Her geçerlilik süresi için döngü
          for (const validityDays of dto.validityOptions) {
            // Uyarlanmış varyant adı oluştur
            const countryName = this.getCountryName(country);
            const variantName = `${countryName} ${dataSizeGB}GB - ${validityDays} Days`;

            // Maya API'deki karşılık için validity offset
            const mayaValidityDays = this.getValidityOffset(validityDays);

            // Fiyat hesaplama
            const price = this.calculatePriceByValidity(
              sizeAdjustedBasePrice,
              validityDays,
              dto.priceAdjustmentStrategy,
              {
                dailyPriceIncrement: dto.dailyPriceIncrement,
                referenceDay: dto.referenceDay,
                customAdjustments: dto.customPriceAdjustments,
              },
            );

            try {
              // ÖNEMLİ: Önce aynı parametrelerle mevcut bir plan tipini kontrol et
              const existingPlanType =
                await this.databaseService.prisma.planType.findFirst({
                  where: {
                    AND: [
                      { countries: { equals: [country] } },
                      { dataQuotaMb: dataQuotaMb },
                      { validityDays: mayaValidityDays },
                      { policyId: policyId },
                    ],
                  },
                });

              let planType;

              if (existingPlanType) {
                // Mevcut plan tipini kullan
                this.logger.log(
                  `Using existing plan type: ${existingPlanType.name} (ID: ${existingPlanType.id})`,
                );
                planType = existingPlanType;
              } else {
                // Yeni plan tipi oluştur
                this.logger.log(`Creating new plan type: ${variantName}`);
                const planTypeData = await this.createMayaPlanTypeForAdmin({
                  name: variantName,
                  dataQuotaMb: dataQuotaMb,
                  validityDays: mayaValidityDays,
                  countries: [country],
                  policyId: policyId,
                });

                // DB'ye yeni plan tipini kaydet
                planType = await this.databaseService.prisma.planType.create({
                  data: {
                    id: planTypeData.uid,
                    name: planTypeData.name,
                    dataQuotaMb: planTypeData.data_quota_mb,
                    validityDays: planTypeData.validity_days,
                    countries: planTypeData.countries_enabled,
                    policyId: planTypeData.policy_id,
                    policyName: planTypeData.policy_name || policyDescription, // GÜNCELLEME: Açıklama ekle
                    uid: planTypeData.uid,
                  },
                });
              }

              // Şimdi planType'a sahip olduğumuza göre, ProductTemplate oluştur veya güncelle
              // Önce bu plan tipine bağlı mevcut bir ürün şablonu var mı kontrol et
              const existingTemplate =
                await this.databaseService.prisma.productTemplate.findFirst({
                  where: { planTypeId: planType.id },
                });

              const countryDetails = this.mapCountryCodesToDetails([
                country,
              ])[0];
              const randomImageUrl =
                await this.s3Service.getRandomImageFromFolder(
                  'product/covers/',
                );

              let productTemplate;

              if (existingTemplate) {
                // Mevcut şablonu güncelle
                productTemplate =
                  await this.databaseService.prisma.productTemplate.update({
                    where: { id: existingTemplate.id },
                    data: {
                      templateName: variantName,
                      region: countryDetails?.alpha2 || country.substring(0, 2),
                      validCountry: [country],
                      price: price,
                      inShowCase: dto.inShowCase,
                      primaryImageUrl: randomImageUrl,
                      description: dto.description,
                    },
                  });

                this.logger.log(
                  `Updated existing product template: ${productTemplate.id}`,
                );
              } else {
                // Yeni şablon oluştur
                productTemplate =
                  await this.databaseService.prisma.productTemplate.create({
                    data: {
                      templateName: variantName,
                      templateGroup: 'LOCAL',
                      region: countryDetails?.alpha2 || country.substring(0, 2),
                      validCountry: [country],
                      trafficPolicyId: policyId,
                      trafficPolicyName:
                        planType.policyName || policyDescription, // GÜNCELLEME: Açıklama ekle
                      maxDataAllowance: dataQuotaMb,
                      validityDays: mayaValidityDays,
                      price: price,
                      slug: await this.generateUniqueSlug(variantName),
                      planTypeId: planType.id,
                      inShowCase: dto.inShowCase,
                      primaryImageUrl: randomImageUrl,
                      description: dto.description,
                    },
                  });

                this.logger.log(
                  `Created new product template: ${productTemplate.id}`,
                );
              }

              // Eğer grup seçildiyse gruba ekle
              // (Bu kısımda değişiklik yok)
              if (
                (dto.groupType === GroupType.GROUP ||
                  dto.groupType === GroupType.BOTH) &&
                groupId
              ) {
                try {
                  // Önce bu ürün zaten gruba ekli mi kontrol et
                  const existingGroupProduct =
                    await this.databaseService.prisma.productGroupProduct.findFirst(
                      {
                        where: {
                          groupId,
                          productId: productTemplate.id,
                        },
                      },
                    );

                  if (!existingGroupProduct) {
                    await this.databaseService.prisma.productGroupProduct.create(
                      {
                        data: {
                          groupId,
                          productId: productTemplate.id,
                        },
                      },
                    );
                    this.logger.log(
                      `Added product ${productTemplate.id} to group ${groupId}`,
                    );
                  } else {
                    this.logger.log(
                      `Product ${productTemplate.id} already in group ${groupId}`,
                    );
                  }
                } catch (error) {
                  this.logger.error(
                    `Failed to add product to group: ${error.message}`,
                  );
                }
              }

              // GÜNCELLEME: policyType ve açıklama eklendi
              details.push({
                country,
                countryName,
                dataSizeGB,
                validityDays,
                planTypeId: planType.id,
                productId: productTemplate.id,
                policyId: policyId,
                policyType: dto.policyType,
                policyDescription: policyDescription,
                status: 'success',
                price,
                isNew: existingPlanType === null || existingTemplate === null,
              });

              createdCount++;
            } catch (error) {
              this.logger.error(
                `Failed to create/update plan for ${country}, ${dataSizeGB}GB, ${validityDays} days:`,
                error,
              );
              details.push({
                country,
                countryName: this.getCountryName(country),
                dataSizeGB,
                validityDays,
                status: 'failed',
                error: error.message || 'Unknown error',
              });
            }
          }
        }
      }

      return {
        success: createdCount > 0,
        createdPlans: createdCount,
        details,
      };
    } catch (error) {
      this.logger.error('Error in createMultiplePlans:', error);
      throw new InternalServerErrorException(
        'Failed to create/update multiple plans',
      );
    }
  }

  private getPolicyIdForDataSize(
    sizeGb: number,
    policyType?: PolicyType,
  ): number {
    return selectPolicyIdForDataSize(sizeGb, policyType);
  }

  private getCountryName(countryCode: string): string {
    try {
      // Özel ülke kodları için
      const specialCountries = {
        XKX: 'Kosovo',
        ANT: 'Netherlands Antilles',
      };

      if (specialCountries[countryCode]) {
        return specialCountries[countryCode];
      }

      const alpha2 = countries.alpha3ToAlpha2(countryCode);
      if (!alpha2) return countryCode;

      const name = countries.getName(alpha2, 'en', { select: 'official' });
      return name || countryCode;
    } catch (error) {
      this.logger.warn(`Error getting country name for code: ${countryCode}`);
      return countryCode;
    }
  }

  private calculatePriceByValidity(
    basePrice: number,
    days: number,
    strategy: PriceAdjustmentStrategy = PriceAdjustmentStrategy.PREDEFINED,
    options?: {
      dailyPriceIncrement?: number;
      referenceDay?: number;
      customAdjustments?: Record<string, number>;
    },
  ): number {
    // Önceden tanımlanmış ayarlamaları kullan
    if (strategy === PriceAdjustmentStrategy.PREDEFINED) {
      const adjustment = DAY_ADJUSTMENT[days] || 0;
      return basePrice + adjustment;
    }

    // Doğrusal strateji (günlük artış/azalış)
    if (strategy === PriceAdjustmentStrategy.LINEAR) {
      const referenceDay = options?.referenceDay || 10;
      const dailyIncrement = options?.dailyPriceIncrement || 0.1;

      const dayDifference = days - referenceDay;
      const priceAdjustment = dayDifference * dailyIncrement;

      return basePrice + priceAdjustment;
    }

    // Özel fiyat ayarlamaları
    if (strategy === PriceAdjustmentStrategy.CUSTOM) {
      const customAdjustments = options?.customAdjustments || {};
      const adjustment = customAdjustments[days.toString()] || 0;

      return basePrice + adjustment;
    }

    return basePrice;
  }

  private getValidityOffset(days: number): number {
    return VALIDITY_OFFSET[days] || days;
  }

  private async createMayaPlanTypeForAdmin(params: {
    name: string;
    dataQuotaMb: number;
    validityDays: number;
    countries: string[];
    policyId: number;
  }): Promise<any> {
    try {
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
          `Failed to create plan type in Maya: ${response.data.message || 'Unknown error'}`,
        );
      }

      return response.data.plan_type;
    } catch (error) {
      this.logger.error('Error creating Maya plan type:', error);
      if (error.response && error.response.data) {
        throw new Error(
          `Maya API error: ${error.response.data.message || JSON.stringify(error.response.data)}`,
        );
      }
      throw error;
    }
  }


  async createVariantTemplate(dto: PlanVariantTemplateDto): Promise<any> {
    try {
      const template = await this.databaseService.prisma.planVariantTemplate.create({
        data: {
          templateName: dto.templateName,
          description: dto.description,
          dataVariants: dto.dataVariants,
          validityVariants: dto.validityVariants,
          policyType: dto.policyType,
          priceStrategy: dto.priceStrategy,
          basePricePerGb: dto.basePricePerGb,
          gbMultipliers: dto.gbMultipliers ? JSON.stringify(dto.gbMultipliers) : null,
          validityModifiers: dto.validityModifiers ? JSON.stringify(dto.validityModifiers) : null,
          fixedPrices: dto.fixedPrices ? JSON.stringify(dto.fixedPrices) : null,
          discountGroup: dto.discountGroup,
          inShowCase: dto.inShowCase,
          planDescription: dto.planDescription,
        }
      });
      
      return {
        success: true,
        templateId: template.id,
        template: {
          ...template,
          gbMultipliers: template.gbMultipliers ? JSON.parse(template.gbMultipliers as string) : null,
          validityModifiers: template.validityModifiers ? JSON.parse(template.validityModifiers as string) : null,
          fixedPrices: template.fixedPrices ? JSON.parse(template.fixedPrices as string) : null,
        }
      };
    } catch (error) {
      this.logger.error('Error creating variant template:', error);
      throw new InternalServerErrorException('Failed to create variant template');
    }
  }

  // Şablonu ülkelere uygulama
async applyTemplateToCountries(dto: ApplyTemplateToCountriesDto): Promise<any> {
  try {
    // 1. Şablonu veritabanından al
    const template = await this.databaseService.prisma.planVariantTemplate.findUnique({
      where: { id: dto.templateId }
    });
    
    if (!template) {
      throw new NotFoundException(`Template with ID ${dto.templateId} not found`);
    }
    
    // 2. Hedef ülkeleri belirle
    let targetCountries: string[] = [];
    
    if (dto.selectionMode === CountrySelectionMode.SPECIFIC) {
      targetCountries = dto.countries || [];
    } 
    else if (dto.selectionMode === CountrySelectionMode.REGION) {
      targetCountries = await this.getCountriesInRegions(dto.regions || []);
    }
    else if (dto.selectionMode === CountrySelectionMode.ALL) {
      const allCountries = await this.getAvailableCountries();
      targetCountries = allCountries.map(c => c.alpha3);
    }
    
    if (targetCountries.length === 0) {
      throw new BadRequestException('No target countries specified');
    }
    
    // 3. Ürün grubu oluştur (istenirse)
    let groupId = null;
    if (dto.createProductGroup && dto.newGroup) {
      const newGroup = await this.databaseService.prisma.productGroup.create({
        data: {
          name: dto.newGroup.name,
          description: dto.newGroup.description || '',
          isRegional: false,
        }
      });
      groupId = newGroup.id;
    }
    
    // 4. Şablonu her ülkeye uygula
    const results = {
      created: 0,
      updated: 0,
      skipped: 0,
      details: [] as any[]
    };
    
    // Fiyat verileri çözümleme
    const priceStrategy = template.priceStrategy as PlanPriceStrategy;
    const basePricePerGb = template.basePricePerGb;
    const gbMultipliers = template.gbMultipliers ? JSON.parse(template.gbMultipliers as string) : {};
    const validityModifiers = template.validityModifiers ? JSON.parse(template.validityModifiers as string) : {};
    const fixedPrices = template.fixedPrices ? JSON.parse(template.fixedPrices as string) : {};
    
    // Her ülke için
    for (const country of targetCountries) {
      const countryName = this.getCountryName(country);
      
      // Her veri boyutu için
      for (const dataSizeGB of template.dataVariants) {
        const dataQuotaMb = dataSizeGB * 1000;
        
        // Veri boyutuna göre politika ID'sini belirle
        const policyId = this.getPolicyIdForDataSize(dataSizeGB, template.policyType as PolicyType);
        const policyName = getPolicyNameById(policyId);
        const policyDescription = getPolicyDescription(policyId);
        
        // Her geçerlilik süresi için
        for (const validityDay of template.validityVariants) {
          // Maya API validityDays değeri
          const mayaValidityDays = this.getValidityOffset(validityDay);
          
          // Fiyat hesaplama
          let price = 0;
          
          if (priceStrategy === PlanPriceStrategy.PER_GB && basePricePerGb) {
            // GB-bazlı fiyatlandırma
            const gbModifier = gbMultipliers[dataSizeGB.toString()] || 1;
            const validityModifier = validityModifiers[validityDay.toString()] || 0;
            price = (basePricePerGb * dataSizeGB * gbModifier) + validityModifier;
          } 
          else if (priceStrategy === PlanPriceStrategy.FIXED) {
            // Sabit fiyatlandırma
            price = fixedPrices?.[dataSizeGB.toString()]?.[validityDay.toString()] || 0;
            
            if (price <= 0) {
              this.logger.warn(`No fixed price found for ${dataSizeGB}GB/${validityDay}days, skipping...`);
              results.skipped++;
              continue;
            }
          }
          
          // Variant adı oluştur
          const variantName = `${countryName} ${dataSizeGB}GB - ${validityDay} Days`;
          
          try {
            // Mevcut plan tipi kontrolü
            const existingPlanType = await this.databaseService.prisma.planType.findFirst({
              where: {
                AND: [
                  { countries: { equals: [country] } },
                  { dataQuotaMb: dataQuotaMb },
                  { validityDays: mayaValidityDays },
                  { policyId: policyId },
                ],
              },
            });
            
            let planType;
            if (existingPlanType) {
              planType = existingPlanType;
            } else {
              // Yeni plan tipi oluştur
              const planTypeData = await this.createMayaPlanTypeForAdmin({
                name: variantName,
                dataQuotaMb: dataQuotaMb,
                validityDays: mayaValidityDays,
                countries: [country],
                policyId: policyId,
              });
              
              planType = await this.databaseService.prisma.planType.create({
                data: {
                  id: planTypeData.uid,
                  name: planTypeData.name,
                  dataQuotaMb: planTypeData.data_quota_mb,
                  validityDays: planTypeData.validity_days,
                  countries: planTypeData.countries_enabled,
                  policyId: planTypeData.policy_id,
                  policyName: planTypeData.policy_name || policyDescription,
                  uid: planTypeData.uid,
                },
              });
            }
            
            // Şablona bağlı ürün şablonu kontrolü
            const existingTemplate = await this.databaseService.prisma.productTemplate.findFirst({
              where: { planTypeId: planType.id },
            });
            
            const countryDetails = this.mapCountryCodesToDetails([country])[0];
            const randomImageUrl = await this.s3Service.getRandomImageFromFolder('product/covers/');
            
            let productTemplate;
            if (existingTemplate) {
              // Mevcut ürünü güncelle (eğer istenirse)
              if (dto.updateExistingProducts) {
                productTemplate = await this.databaseService.prisma.productTemplate.update({
                  where: { id: existingTemplate.id },
                  data: {
                    templateName: variantName,
                    region: countryDetails?.alpha2 || country.substring(0, 2),
                    validCountry: [country],
                    price: price,
                    inShowCase: template.inShowCase,
                    primaryImageUrl: randomImageUrl,
                    description: template.planDescription,
                  },
                });
                results.updated++;
              } else {
                productTemplate = existingTemplate;
                results.skipped++;
              }
            } else {
              // Yeni ürün şablonu oluştur
              productTemplate = await this.databaseService.prisma.productTemplate.create({
                data: {
                  templateName: variantName,
                  templateGroup: 'LOCAL',
                  region: countryDetails?.alpha2 || country.substring(0, 2),
                  validCountry: [country],
                  trafficPolicyId: policyId,
                  trafficPolicyName: planType.policyName || policyDescription,
                  maxDataAllowance: dataQuotaMb,
                  validityDays: mayaValidityDays,
                  price: price,
                  slug: await this.generateUniqueSlug(variantName),
                  planTypeId: planType.id,
                  inShowCase: template.inShowCase,
                  primaryImageUrl: randomImageUrl,
                  description: template.planDescription,
                },
              });
              results.created++;
            }
            
            // Ürün-Şablon ilişkisi oluştur/güncelle
            await this.databaseService.prisma.templateProductRelation.upsert({
              where: {
                templateId_productId: {
                  templateId: template.id,
                  productId: productTemplate.id
                }
              },
              update: {},
              create: {
                templateId: template.id,
                productId: productTemplate.id
              }
            });
            
            // Ürünü gruba ekle (eğer grup oluşturulduysa)
            if (groupId) {
              await this.addProductToGroup(productTemplate.id, groupId);
            }
            
            // Detaylara ekle
            results.details.push({
              country,
              countryName,
              dataSizeGB,
              validityDays: validityDay,
              planTypeId: planType.id,
              productId: productTemplate.id,
              policyId,
              policyDescription,
              status: 'success',
              price,
              isNew: existingTemplate === null,
            });
          } catch (error) {
            this.logger.error(
              `Failed to process variant for ${country}, ${dataSizeGB}GB, ${validityDay} days:`,
              error,
            );
            
            results.details.push({
              country,
              countryName,
              dataSizeGB,
              validityDays: validityDay,
              status: 'failed',
              error: error.message || 'Unknown error',
            });
            
            results.skipped++;
          }
        }
      }
    }
    
    return {
      success: true,
      ...results,
      targetCountriesCount: targetCountries.length,
      totalVariants: template.dataVariants.length * template.validityVariants.length * targetCountries.length,
    };
  } catch (error) {
    this.logger.error('Error applying variant template:', error);
    throw error instanceof HttpException 
      ? error 
      : new InternalServerErrorException('Failed to apply variant template');
  }
}

private async getCountriesInRegions(regions: string[]): Promise<string[]> {
  const allCountries: string[] = [];
  
  for (const region of regions) {
    if (REGION_CONFIG[region as keyof typeof REGION_CONFIG]) {
      allCountries.push(...REGION_CONFIG[region as keyof typeof REGION_CONFIG].countries);
    }
  }
  
  // Tekrarlı ülkeleri temizle
  return [...new Set(allCountries)];
}

private async addProductToGroup(productId: number, groupId: number): Promise<void> {
  try {
    // Önce bu ürün-grup ilişkisi var mı kontrol et
    const existingRelation = await this.databaseService.prisma.productGroupProduct.findFirst({
      where: {
        groupId,
        productId,
      },
    });
    
    if (!existingRelation) {
      await this.databaseService.prisma.productGroupProduct.create({
        data: {
          groupId,
          productId,
        },
      });
    }
  } catch (error) {
    this.logger.error(`Failed to add product ${productId} to group ${groupId}:`, error);
  }
}

// Şablonları listeleme
async getVariantTemplates(): Promise<any> {
  try {
    const templates = await this.databaseService.prisma.planVariantTemplate.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        _count: {
          select: { productRelations: true }
        }
      }
    });
    
    return templates.map(template => ({
      ...template,
      productsCount: template._count.productRelations,
      gbMultipliers: template.gbMultipliers ? JSON.parse(template.gbMultipliers as string) : null,
      validityModifiers: template.validityModifiers ? JSON.parse(template.validityModifiers as string) : null,
      fixedPrices: template.fixedPrices ? JSON.parse(template.fixedPrices as string) : null,
    }));
  } catch (error) {
    this.logger.error('Error fetching variant templates:', error);
    throw new InternalServerErrorException('Failed to fetch variant templates');
  }
}

// Belirli şablonu getirme
async getVariantTemplate(id: string): Promise<any> {
  try {
    const template = await this.databaseService.prisma.planVariantTemplate.findUnique({
      where: { id },
      include: {
        productRelations: {
          include: {
            product: true
          }
        }
      }
    });
    
    if (!template) {
      throw new NotFoundException(`Template with ID ${id} not found`);
    }
    
    return {
      ...template,
      gbMultipliers: template.gbMultipliers ? JSON.parse(template.gbMultipliers as string) : null,
      validityModifiers: template.validityModifiers ? JSON.parse(template.validityModifiers as string) : null,
      fixedPrices: template.fixedPrices ? JSON.parse(template.fixedPrices as string) : null,
    };
  } catch (error) {
    if (error instanceof NotFoundException) {
      throw error;
    }
    this.logger.error(`Error fetching variant template ${id}:`, error);
    throw new InternalServerErrorException('Failed to fetch variant template');
  }
}

// Şablonu güncelleme
async updateVariantTemplate(id: string, dto: PlanVariantTemplateDto): Promise<any> {
  try {
    const existingTemplate = await this.databaseService.prisma.planVariantTemplate.findUnique({
      where: { id }
    });
    
    if (!existingTemplate) {
      throw new NotFoundException(`Template with ID ${id} not found`);
    }
    
    const updatedTemplate = await this.databaseService.prisma.planVariantTemplate.update({
      where: { id },
      data: {
        templateName: dto.templateName,
        description: dto.description,
        dataVariants: dto.dataVariants,
        validityVariants: dto.validityVariants,
        policyType: dto.policyType,
        priceStrategy: dto.priceStrategy,
        basePricePerGb: dto.basePricePerGb,
        gbMultipliers: dto.gbMultipliers ? JSON.stringify(dto.gbMultipliers) : null,
        validityModifiers: dto.validityModifiers ? JSON.stringify(dto.validityModifiers) : null,
        fixedPrices: dto.fixedPrices ? JSON.stringify(dto.fixedPrices) : null,
        discountGroup: dto.discountGroup,
        inShowCase: dto.inShowCase,
        planDescription: dto.planDescription,
      }
    });
    
    return {
      success: true,
      templateId: updatedTemplate.id,
      template: {
        ...updatedTemplate,
        gbMultipliers: updatedTemplate.gbMultipliers ? JSON.parse(updatedTemplate.gbMultipliers as string) : null,
        validityModifiers: updatedTemplate.validityModifiers ? JSON.parse(updatedTemplate.validityModifiers as string) : null,
        fixedPrices: updatedTemplate.fixedPrices ? JSON.parse(updatedTemplate.fixedPrices as string) : null,
      }
    };
  } catch (error) {
    if (error instanceof NotFoundException) {
      throw error;
    }
    this.logger.error(`Error updating variant template ${id}:`, error);
    throw new InternalServerErrorException('Failed to update variant template');
  }
}

// Şablonu silme
async deleteVariantTemplate(id: string): Promise<any> {
  try {
    // Önce ilişkileri sil
    await this.databaseService.prisma.templateProductRelation.deleteMany({
      where: { templateId: id }
    });
    
    // Sonra şablonu sil
    await this.databaseService.prisma.planVariantTemplate.delete({
      where: { id }
    });
    
    return {
      success: true,
      message: `Template with ID ${id} and its relations deleted successfully`
    };
  } catch (error) {
    this.logger.error(`Error deleting variant template ${id}:`, error);
    throw new InternalServerErrorException('Failed to delete variant template');
  }
}
  
 /**
   * Admin method to get all product templates with pagination and filtering
   */
 async getAdminProductTemplates(options: {
  page: number;
  limit: number;
  sortBy: string;
  sortDirection: 'asc' | 'desc';
  search?: string;
  templateGroup?: TemplateGroup;
  region?: string;
  minPrice?: number;
  maxPrice?: number;
  inShowCase?: boolean;
}) {
  try {
    const {
      page,
      limit,
      sortBy,
      sortDirection,
      search,
      templateGroup,
      region,
      minPrice,
      maxPrice,
      inShowCase,
    } = options;

    // Build where conditions
    const where: Prisma.ProductTemplateWhereInput = {};

    // Apply search if provided
    if (search) {
      where.OR = [
        { templateName: { contains: search, mode: 'insensitive' } },
        { slug: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
      ];
    }

    // Apply other filters
    if (templateGroup) {
      where.templateGroup = templateGroup;
    }

    if (region) {
      where.region = { equals: region, mode: 'insensitive' };
    }

    if (minPrice !== undefined || maxPrice !== undefined) {
      where.price = {};
      if (minPrice !== undefined) {
        where.price.gte = minPrice;
      }
      if (maxPrice !== undefined) {
        where.price.lte = maxPrice;
      }
    }

    if (inShowCase !== undefined) {
      where.inShowCase = inShowCase;
    }

    // Count total before pagination
    const total = await this.databaseService.prisma.productTemplate.count({
      where,
    });

    // Get data with pagination
    const data = await this.databaseService.prisma.productTemplate.findMany({
      where,
      skip: (page - 1) * limit,
      take: limit,
      orderBy: { [sortBy]: sortDirection },
      include: {
        planType: true,
      },
    });

    return {
      data,
      meta: {
        total,
        page,
        limit,
        lastPage: Math.ceil(total / limit) || 1,
      },
    };
  } catch (error) {
    this.logger.error('Error fetching admin product templates:', error);
    throw new InternalServerErrorException('Failed to fetch product templates');
  }
}

/**
   * Admin method to get a single product template with detailed information
   */
async getAdminProductById(id: number) {
  try {
    const product = await this.databaseService.prisma.productTemplate.findUnique({
      where: { id },
      include: {
        planType: true,
        productGroupProducts: {
          include: {
            group: true
          }
        }
      },
    });

    if (!product) {
      throw new NotFoundException(`Product template with ID ${id} not found`);
    }

    return product;
  } catch (error) {
    if (error instanceof NotFoundException) {
      throw error;
    }
    this.logger.error(`Error fetching product template with ID ${id}:`, error);
    throw new InternalServerErrorException('Failed to fetch product template');
  }
}

  /**
   * Admin method to update a product template
   */
  async updateProductTemplate(id: number, updateData: UpdateProductTemplateDto) {
    try {
   
      const existingProduct = await this.databaseService.prisma.productTemplate.findUnique({
        where: { id },
      });

      if (!existingProduct) {
        throw new NotFoundException(`Product template with ID ${id} not found`);
      }

     
      let slug: string | undefined;
      if (updateData.templateName) {
        slug = await this.generateUniqueSlug(updateData.templateName);
      }

    
      const updatedProduct = await this.databaseService.prisma.productTemplate.update({
        where: { id },
        data: {
          ...updateData,
          ...(slug && { slug }),
        },
      });

      return updatedProduct;
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }
      this.logger.error(`Error updating product template with ID ${id}:`, error);
      throw new InternalServerErrorException('Failed to update product template');
    }
  }


  async deleteProductTemplate(id: number) {
    try {

      const existingProduct = await this.databaseService.prisma.productTemplate.findUnique({
        where: { id },
      });

      if (!existingProduct) {
        throw new NotFoundException(`Product template with ID ${id} not found`);
      }

      // Check if there are any orders associated with this product
      const ordersCount = await this.databaseService.prisma.order.count({
        where: { productId: id },
      });

      if (ordersCount > 0) {
        throw new BadRequestException(
          `Cannot delete product template with ID ${id} because it has ${ordersCount} associated orders`
        );
      }

      // Delete product template
      await this.databaseService.prisma.productTemplate.delete({
        where: { id },
      });

      return { success: true, message: `Product template with ID ${id} deleted successfully` };
    } catch (error) {
      if (error instanceof NotFoundException || error instanceof BadRequestException) {
        throw error;
      }
      this.logger.error(`Error deleting product template with ID ${id}:`, error);
      throw new InternalServerErrorException('Failed to delete product template');
    }
  }

}
