import {
  Controller,
  Get,
  UseGuards,
  Post,
  Body,
  Param,
  Req,
} from '@nestjs/common';
import { CustomerService } from './customer.service';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { RoleGuard } from 'src/auth/guards/role.guard';
import { Roles } from 'src/auth/decorators/role.decorator';
import { Role } from '@prisma/client';
import { CreateCustomerDto } from './dto/create-customer.dto';
import { OwnershipGuard } from 'src/auth/guards/ownership.guard';

@Controller('customer')
export class CustomerController {
  constructor(private readonly customerService: CustomerService) {}
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(Role.ADMIN)
  @Get('list')
  async getEsimList() {
    return this.customerService.getCustomers();
  }

  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(Role.USER)
  @Get(':id')
  async getCustomerById(@Param('id') id: number, @Req() req) {
    const userId = req.user.sub;
    console.log(userId);
    return this.customerService.getCustomerById(id, userId);
  }
}
