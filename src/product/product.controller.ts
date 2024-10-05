import {
  Controller,
  Post,
  Body,
  UseGuards,
  Get,
  Query,
  Param,
  ValidationPipe,
} from '@nestjs/common';
import { ProductService } from './product.service';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { CreateProductTemplateDTO } from './dto/create-product.dto';
import { Prisma, TemplateGroup } from '@prisma/client';
import { FilterProductDTO } from './dto/filter-products.dto';
import { UsePipes } from '@nestjs/common';
@Controller('product')
export class ProductController {
  constructor(private readonly productService: ProductService) {}

  @Post('create')
  @UseGuards(JwtAuthGuard)
  async createProductTemplate(@Body() body: CreateProductTemplateDTO) {
    try {
      const result = await this.productService.createProductTemplate(body);
      return result;
    } catch (error) {
      return { message: error.message };
    }
  }

  @Get('popular')
  async getMostPopularProducts(@Query('limit') limit?: number) {
    const products = await this.productService.getMostPopularProducts(limit);
    return products;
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

  @Get('filter')
  async filterProducts(@Query() query: FilterProductDTO) {
    return this.productService.filterProducts(query);
  }

  @Get(':id')
  async getProductById(@Param('id') id: number) {
    const product = await this.productService.getProductById(id);
    return product;
  }
}
