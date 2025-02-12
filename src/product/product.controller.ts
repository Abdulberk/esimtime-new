import {
  Controller,
  Post,
  Body,
  UseGuards,
  Get,
  Query,
  Param,
  Patch,
  Logger,
  InternalServerErrorException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { ProductService, REGION_CONFIG } from './product.service';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { CreateProductTemplateDTO } from './dto/create-product.dto';
import { FilterProductDTO } from './dto/filter-products.dto';
import { Role } from '@prisma/client';
import { RoleGuard } from 'src/auth/guards/role.guard';
import { Roles } from 'src/auth/decorators/role.decorator';
import { ToggleShowcaseDTO } from './dto/toggle-showcase.dto';
import { DatabaseService } from 'src/database/database.service';
import { UnlimitedSyncRequest } from './types/unlimited-sync.types';

@Controller('product')
export class ProductController {
  private readonly logger = new Logger(ProductController.name);
  constructor(
    private readonly productService: ProductService,
    private readonly databaseService: DatabaseService,
  ) {}

  @Post('create')
  @UseGuards(JwtAuthGuard)
  async createProductTemplate(@Body() body: CreateProductTemplateDTO) {
    try {
      const result = await this.productService.createProductTemplate(body);
      await this.productService.updateCountriesCache();

      return result;
    } catch (error) {
      return { message: error.message };
    }
  }

  @Get('popular')
  async getMostPopularProducts(@Query('limit') limit?: string) {
    const parsedLimit = limit ? parseInt(limit, 10) : 6;

    const validLimit = isNaN(parsedLimit) ? 6 : parsedLimit;
    const products =
      await this.productService.getMostPopularProducts(validLimit);
    return products;
  }

  @Get('popular-countries')
  async getPopularCountries(@Query('limit') limit?: string) {
    const parsedLimit = limit ? parseInt(limit, 10) : 6;
    const validLimit = isNaN(parsedLimit) ? 6 : parsedLimit;
    const countries = await this.productService.getPopularCountries(validLimit);
    return countries;
  }

  @Get(':id/variants')
  async getProductWithVariants(@Param('id') id: string) {
    return await this.productService.getProductWithVariants(Number(id));
  }

  @Patch('toggle-showcase')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(Role.ADMIN)
  async toggleInShowcase(
    @Body() toggleShowcaseDTO: ToggleShowcaseDTO,
    @Query('status') status: boolean,
  ): Promise<{ message: string }> {
    const resultMessage = await this.productService.toggleInShowcase(
      toggleShowcaseDTO.productIds,
      status,
    );
    return { message: resultMessage };
  }

  @Get('all')
  @UseGuards(JwtAuthGuard)
  async getAllProductTemplates() {
    try {
      const result = await this.productService.getAllProductTemplates();
      return result;
    } catch (error) {
      return { message: error.message };
    }
  }

  @Post('save')
  async saveProducts(@Body() body: { products: any[] }) {
    return this.productService.saveProducts(body.products);
  }

  @Get('available-countries')
  async getAvailableCountries() {
    try {
      return await this.productService.getAvailableCountries();
    } catch (error) {
      this.logger.error('Failed to fetch available countries', {
        error: error.message,
        stack: error.stack,
      });

      throw new InternalServerErrorException(
        'Unable to retrieve country list at this time',
      );
    }
  }

  @Post('save/plan-types')
  async savePlanTypes(@Body() body: { planTypes: any[] }) {
    return this.productService.savePlanTypes(body.planTypes);
  }

  @Get('filter')
  async filterProducts(@Query() query: FilterProductDTO) {
    return this.productService.filterProducts(query);
  }

  @Get('sync-templates')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(Role.ADMIN)
  async syncTemplates() {
    try {
      const result = await this.productService.syncProductTemplates();
      return {
        success: true,
        message: result,
      };
    } catch (error) {
      throw new InternalServerErrorException(
        error.message || 'Failed to sync product templates',
      );
    }
  }

  @Get('sitemap-data')
  async getSitemapData() {
    return this.productService.getSitemapData();
  }

  @Get(':id')
  async getProductById(@Param('id') id: number) {
    const product = await this.productService.getProductById(id);
    return product;
  }

  @Get('debug/maya-products')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(Role.USER)
  async getDebugMayaProducts() {
    const mayaProducts = await this.databaseService.prisma.mayaProduct.findMany(
      {
        take: 10,
      },
    );
    return mayaProducts;
  }

  @Get('debug/product-templates')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(Role.USER)
  async getDebugProductTemplates() {
    const templates =
      await this.databaseService.prisma.productTemplate.findMany({
        take: 10,
        orderBy: {
          createdAt: 'desc',
        },
        include: {
          planType: true,
        },
      });
    return templates;
  }

  @Post('reset-and-sync')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(Role.ADMIN)
  async resetAndSync() {
    return this.productService.resetAndSyncProductTemplates();
  }

  @Get('country/:code')
  async getCountryDetails(@Param('code') countryCode: string) {
    return this.productService.getCountryDetails(countryCode);
  }

  @Get('region/:code')
  async getRegionDetails(@Param('code') regionCode: string) {
    return this.productService.getRegionDetails(regionCode);
  }
  /* 
  @Post('test-unlimited-variants')
  async testUnlimitedVariants() {
    try {
      // Önce Nepal için test edelim
      await this.productService.createUnlimitedVariants('NPL', 'Nepal');
      return {
        success: true,
        message: 'Successfully created unlimited variants for Nepal',
      };
    } catch (error) {
      this.logger.error('Failed to create unlimited variants:', error);
      throw new InternalServerErrorException(
        'Failed to create unlimited variants: ' + error.message,
      );
    }
  } */

  @Post('create-unlimited-variants-bulk')
  async createUnlimitedVariantsBulk(
    @Query('batchSize') batchSize: number = 5, // Aynı anda işlenecek ülke sayısı
    @Query('limit') limit?: number,
    @Query('startIndex') startIndex?: number,
  ) {
    try {
      const availableCountries =
        await this.productService.getAvailableCountries();

      const countriesToProcess =
        limit && startIndex !== undefined
          ? availableCountries.slice(startIndex, startIndex + limit)
          : availableCountries;

      const results = [];

      // Ülkeleri batch'lere böl
      for (let i = 0; i < countriesToProcess.length; i += batchSize) {
        const batch = countriesToProcess.slice(i, i + batchSize);

        // Her batch'i paralel işle
        const batchResults = await Promise.all(
          batch.map(async (country) => {
            try {
              await this.productService.createUnlimitedVariants(
                country.alpha3,
                country.name,
              );

              return {
                country: country.alpha3,
                name: country.name,
                status: 'success',
              };
            } catch (error) {
              return {
                country: country.alpha3,
                name: country.name,
                status: 'failed',
                error: error.message,
              };
            }
          }),
        );

        results.push(...batchResults);

        // Her batch arasında kısa bir bekleme
        await new Promise((resolve) => setTimeout(resolve, 500));
      }

      return {
        success: true,
        totalProcessed: results.length,
        successCount: results.filter((r) => r.status === 'success').length,
        failureCount: results.filter((r) => r.status === 'failed').length,
        results,
      };
    } catch (error) {
      this.logger.error('Failed to create unlimited variants:', error);
      throw new InternalServerErrorException(
        'Failed to create unlimited variants: ' + error.message,
      );
    }
  }

  @Post('create-missing-unlimited-variants')
  async createMissingUnlimitedVariants(
    @Query('batchSize') batchSize: number = 10,
    @Query('limit') limit?: number,
    @Query('startIndex') startIndex?: number,
  ) {
    try {
      const availableCountries =
        await this.productService.getAvailableCountries();

      const countriesToProcess =
        limit && startIndex !== undefined
          ? availableCountries.slice(startIndex, startIndex + limit)
          : availableCountries;

      const results = [];
      const summary = {
        totalCountries: countriesToProcess.length,
        processedCount: 0,
        countriesWithAllVariants: 0,
        countriesWithMissingVariants: 0,
        failedCountries: 0,
        createdPlanTypes: 0,
        failedPlanTypes: 0,
      };

      for (let i = 0; i < countriesToProcess.length; i += batchSize) {
        const batch = countriesToProcess.slice(i, i + batchSize);

        const batchResults = await Promise.all(
          batch.map(async (country) => {
            try {
              const result =
                await this.productService.createMissingUnlimitedVariants(
                  country.alpha3,
                  country.name,
                );

              summary.processedCount++;

              if (result.status === 'complete') {
                summary.countriesWithAllVariants++;
              } else if (result.status === 'created') {
                summary.countriesWithMissingVariants++;
                summary.createdPlanTypes += result.createdCount || 0;
                summary.failedPlanTypes += result.failedCount || 0;
              }

              return {
                country: country.alpha3,
                name: country.name,
                ...result,
              };
            } catch (error) {
              summary.processedCount++;
              summary.failedCountries++;

              return {
                country: country.alpha3,
                name: country.name,
                status: 'failed',
                error: error.message,
              };
            }
          }),
        );

        results.push(...batchResults);

        // Her batch arasında rate limiting için bekle
        await new Promise((resolve) => setTimeout(resolve, 1000));

        // Her batch sonrası log
        this.logger.log(
          `Processed batch ${Math.floor(i / batchSize) + 1} of ${Math.ceil(countriesToProcess.length / batchSize)}`,
        );
      }

      return {
        success: true,
        summary,
        results,
      };
    } catch (error) {
      this.logger.error('Failed to create unlimited variants:', error);
      throw new InternalServerErrorException(
        'Failed to create unlimited variants: ' + error.message,
      );
    }
  }

  @Post('create-local-unlimited-plans')
  async createLocalUnlimitedPlans(@Body('countryCode') countryCode?: string) {
    try {
      return {
        success: true,
        countryCode,
        results:
          await this.productService.createLocalUnlimitedPlans(countryCode),
      };
    } catch (error) {
      throw new InternalServerErrorException(
        `Failed to create local unlimited plans: ${error.message}`,
      );
    }
  }
}
