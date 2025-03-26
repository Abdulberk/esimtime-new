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
  Delete,
  DefaultValuePipe,
  ParseIntPipe,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { ProductService } from './product.service';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { CreateProductTemplateDTO } from './dto/create-product.dto';
import { FilterProductDTO } from './dto/filter-products.dto';
import { Role } from '@prisma/client';
import { RoleGuard } from 'src/auth/guards/role.guard';
import { Roles } from 'src/auth/decorators/role.decorator';
import { ToggleShowcaseDTO } from './dto/toggle-showcase.dto';
import { DatabaseService } from 'src/database/database.service';
import * as path from 'path';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  BulkFixedPriceUpdateDto,
  BulkPercentagePriceUpdateDto,
  BulkStatusUpdateDto,
} from './dto/bulk-pricing.dto';
import {
  CreateProductGroupDto,
  UpdateProductGroupDto,
} from './dto/product-group.dto';
import { CreatePlanVariantsDto } from './dto/create-plan-variants.dto';
import { CreateMultiPlanDto } from './dto/create-multi-plan.dto';
import { ApplyTemplateToCountriesDto, PlanVariantTemplateDto } from './dto/variant-template.dto';
import { UpdateProductTemplateDto } from './dto/update-product.dto';
import { AdminFilterProductsDto } from './dto/admin-filter-products.dto';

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

  @Post('test-price-update')
  async testPriceUpdate() {
    const filePath = path.resolve(
      process.cwd(),
      'src',
      'product',
      'maya-prices.xlsx',
    );
    this.logger.log(`Reading XLSX from: ${filePath}`);

    const testCountries = ['Papua New Guinea'];

    return this.productService.updateProductPricesFromXlsx(
      filePath,
      testCountries,
    );
  }

  @Post('price-update-all')
  async updateAllPrices() {
    const filePath = path.resolve(
      process.cwd(),
      'src',
      'product',
      'maya-prices.xlsx',
    );
    return this.productService.updateProductPricesFromXlsx(filePath, []);
  }

  @Post('delete-unlimited')
  async deleteUnlimited() {
    return await this.productService.deleteUnlimitedRecords();
  }

  @Post('test-create-unlimited-csv')
  async testCreateUnlimitedCsv(@Query('countries') countriesQuery?: string) {
    const testCountries = countriesQuery
      ? countriesQuery.split(',').map((c) => c.trim())
      : [];

    const filePath = path.resolve(
      process.cwd(),
      'src',
      'product',
      'maya-unlimited.xlsx',
    );

    return await this.productService.createOrUpdateUnlimitedTemplatesFromCsv(
      filePath,
      testCountries,
    );
  }

  @Delete('unlimited-lite')
  async deleteUnlimitedLiteTemplates(): Promise<{ message: string }> {
    const message = await this.productService.deleteUnlimitedLiteTemplates();
    return { message };
  }

  @Post('test-create-regional-plans')
  async testCreateRegionalPlans(@Query('regions') regionsQuery?: string) {
    const testRegions = regionsQuery
      ? regionsQuery.split(',').map((r) => r.trim())
      : [];

    const filePath = path.resolve(
      process.cwd(),
      'src',
      'product',
      'maya-regionals2.xlsx',
    );

    this.logger.log(
      `Starting createOrUpdateRegionalPlansFromXlsx with testRegions=[${testRegions.join(', ')}], filePath=${filePath}`,
    );

    return this.productService.createOrUpdateRegionalPlansFromXlsx(
      filePath,
      testRegions,
    );
  }

  @Post('delete-regional-templates')
  async deleteRegionalUnlimitedTemplates() {
    return await this.productService.deleteRegionalTemplates();
  }

  @Post('test-create-africa-plans')
  async testCreateAfricaPlans(): Promise<string> {
    return this.productService.createAfricaPlanVariants();
  }

  @Post('sync-africa-plans')
  async syncAfricaPlans(): Promise<string> {
    return this.productService.syncAfricaPlanTypesFromMaya();
  }

  @Get('admin/plan-types')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(Role.ADMIN)
  async getAllPlanTypes(
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(10), ParseIntPipe) limit: number,
    @Query('sortBy') sortBy: string = 'createdAt',
    @Query('sortDirection') sortDirection: 'asc' | 'desc' = 'desc',
    @Query('search') search?: string,
  ) {
    return this.productService.getAllPlanTypes({
      page,
      limit,
      sortBy,
      sortDirection,
      search,
    });
  }

  // Aktif plan tiplerini listeleme (bir eSIM'e tanımlanmış)
  @Get('admin/plan-types/active')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(Role.ADMIN)
  async getActivePlanTypes(
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(10), ParseIntPipe) limit: number,
  ) {
    return this.productService.getActivePlanTypes(page, limit);
  }

  // Yeni plan oluşturma (çoklu varyantlarla)
  @Post('admin/create-multiple')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(Role.ADMIN)
  async createMultiplePlans(@Body() createMultiPlanDto: CreateMultiPlanDto) {
    return this.productService.createMultiplePlans(createMultiPlanDto);
  }

  @Post('admin/variant-templates')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(Role.ADMIN)
  async createVariantTemplate(@Body() dto: PlanVariantTemplateDto) {
    return this.productService.createVariantTemplate(dto);
  }

  // Şablonu ülkelere uygulama
  @Post('admin/apply-template')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(Role.ADMIN)
  async applyTemplateToCountries(@Body() dto: ApplyTemplateToCountriesDto) {
    return this.productService.applyTemplateToCountries(dto);
  }

  // Mevcut şablonları listeleme
  @Get('admin/variant-templates')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(Role.ADMIN)
  async getVariantTemplates() {
    return this.productService.getVariantTemplates();
  }

  // Belirli şablonu getirme
  @Get('admin/variant-templates/:id')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(Role.ADMIN)
  async getVariantTemplate(@Param('id') id: string) {
    return this.productService.getVariantTemplate(id);
  }

  // Şablonu güncelleme
  @Patch('admin/variant-templates/:id')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(Role.ADMIN)
  async updateVariantTemplate(
    @Param('id') id: string,
    @Body() dto: PlanVariantTemplateDto,
  ) {
    return this.productService.updateVariantTemplate(id, dto);
  }

  // Şablonu silme
  @Delete('admin/variant-templates/:id')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(Role.ADMIN)
  async deleteVariantTemplate(@Param('id') id: string) {
    return this.productService.deleteVariantTemplate(id);
  }

  @Get('admin/templates')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(Role.ADMIN)
  async getAdminProductTemplates(
    @Query() filterDto: AdminFilterProductsDto,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(10), ParseIntPipe) limit: number,
    @Query('sortBy') sortBy: string = 'createdAt',
    @Query('sortDirection') sortDirection: 'asc' | 'desc' = 'desc',
  ) {
    return this.productService.getAdminProductTemplates({
      ...filterDto,
      page,
      limit,
      sortBy,
      sortDirection,
    });
  }

  // Get single product template details for admin
  @Get('admin/templates/:id')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(Role.ADMIN)
  async getAdminProductById(@Param('id', ParseIntPipe) id: number) {
    return this.productService.getAdminProductById(id);
  }

  // Update an existing product template
  @Patch('admin/templates/:id')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(Role.ADMIN)
  async updateProductTemplate(
    @Param('id', ParseIntPipe) id: number,
    @Body() updateDto: UpdateProductTemplateDto,
  ) {
    return this.productService.updateProductTemplate(id, updateDto);
  }

  // Delete a product template
  @Delete('admin/templates/:id')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(Role.ADMIN)
  async deleteProductTemplate(@Param('id', ParseIntPipe) id: number) {
    return this.productService.deleteProductTemplate(id);
  }
}
