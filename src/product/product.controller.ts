import { Controller, Post, Body, UseGuards, Get, Query } from '@nestjs/common';
import { ProductService } from './product.service';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { CreateProductTemplateDTO } from './dto/create-product.dto';
import { Prisma, TemplateGroup } from '@prisma/client';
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
  async filterProducts(
    @Query('type') type: TemplateGroup,
    @Query('region') region?: string,
    @Query('country') country?: string,
  ) {
    return this.productService.filterProducts(type, region, country);
  }
}
