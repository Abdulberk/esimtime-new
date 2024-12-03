// src/payment/coinbase/coinbase.controller.ts
import {
  Controller,
  Post,
  Body,
  Get,
  Param,
  UseGuards,
  HttpStatus,
  HttpException,
} from '@nestjs/common';
import { CoinbaseService } from './coinbase.service';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { RoleGuard } from 'src/auth/guards/role.guard';
import { Roles } from 'src/auth/decorators/role.decorator';
import { Role } from '@prisma/client';
import { CurrentUser } from 'src/auth/decorators/current-user.decorator';

@ApiTags('Crypto Payment')
@Controller('payment/crypto')
export class CoinbaseController {
  constructor(private readonly coinbaseService: CoinbaseService) {}

  @Post('create-charge')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(Role.USER)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create a new crypto payment charge' })
  @ApiResponse({ status: 201, description: 'Charge created successfully' })
  async createCharge(
    @CurrentUser() userId: number,
    @Body('amount') amount: number,
  ) {
    try {
      return await this.coinbaseService.createCharge(userId, amount);
    } catch (error) {
      throw new HttpException(
        error.message || 'Failed to create charge',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('charge/:chargeId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get charge details' })
  @ApiResponse({
    status: 200,
    description: 'Charge details retrieved successfully',
  })
  async getCharge(@Param('chargeId') chargeId: string) {
    try {
      return await this.coinbaseService.getCharge(chargeId);
    } catch (error) {
      throw new HttpException(
        error.message || 'Failed to retrieve charge',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Post('verify-charge')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Verify a charge' })
  @ApiResponse({ status: 200, description: 'Charge verified successfully' })
  async verifyCharge(
    @CurrentUser() userId: number,
    @Body('chargeId') chargeId: string,
  ) {
    try {
      return await this.coinbaseService.verifyCharge(chargeId, userId);
    } catch (error) {
      throw new HttpException(
        error.message || 'Failed to verify charge',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('transactions')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get user crypto transactions' })
  @ApiResponse({
    status: 200,
    description: 'Transactions retrieved successfully',
  })
  async getUserTransactions(@CurrentUser() userId: number) {
    try {
      return await this.coinbaseService.getUserCryptoTransactions(userId);
    } catch (error) {
      throw new HttpException(
        error.message || 'Failed to retrieve transactions',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }
}
