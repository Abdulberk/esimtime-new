import {
  Controller,
  Post,
  Body,
  Get,
  Param,
  UseGuards,
  Query,
  HttpStatus,
  HttpException,
  Logger,
} from '@nestjs/common';
import { CryptoPaymentService } from './crypto.service';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { CreatePaymentDto } from './dto/create-payment.dto';
import { VerifyPaymentDto } from './dto/verify-payment.dto';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiQuery,
  ApiParam,
} from '@nestjs/swagger';
import { RoleGuard } from 'src/auth/guards/role.guard';
import { Roles } from 'src/auth/decorators/role.decorator';
import { Role, CryptoPaymentStatus } from '@prisma/client';
import { CryptoCurrency } from './constants';
import { DatabaseService } from 'src/database/database.service';

@ApiTags('Crypto Payment')
@Controller('payment/crypto')
export class CryptoPaymentController {
  private readonly logger = new Logger(CryptoPaymentController.name);
  constructor(
    private readonly cryptoPaymentService: CryptoPaymentService,
    private readonly databaseService: DatabaseService,
  ) {}

  @Post()
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(Role.USER)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create a new crypto payment' })
  @ApiResponse({
    status: 201,
    description: 'Payment created successfully',
  })
  async createPayment(
    @CurrentUser() userId: number,
    @Body() dto: CreatePaymentDto,
  ) {
    try {
      return await this.cryptoPaymentService.createPayment(userId, dto);
    } catch (error) {
      throw new HttpException(
        error.message || 'Failed to create payment',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Post('verify')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Verify a crypto payment' })
  @ApiResponse({
    status: 200,
    description: 'Payment verified successfully',
  })
  async verifyPayment(@Body() dto: VerifyPaymentDto) {
    try {
      return await this.cryptoPaymentService.verifyPayment(dto);
    } catch (error) {
      throw new HttpException(
        error.message || 'Failed to verify payment',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('test-transactions')
  @UseGuards(JwtAuthGuard)
  async testTransactions(@CurrentUser() userId: number) {
    const allTransactions =
      await this.databaseService.prisma.cryptoTransaction.findMany();

    return {
      success: true,
      count: allTransactions.length,
      transactions: allTransactions,
    };
  }

  @Get('transactions')
  @UseGuards(JwtAuthGuard)
  async getTransactions(
    @CurrentUser() userId: number,
    @Query('status') status?: CryptoPaymentStatus,
    @Query('currency') currency?: CryptoCurrency,
  ) {
    this.logger.debug('Transaction request received:', {
      userId,
      status,
      currency,
      timestamp: new Date().toISOString(),
    });

    const result = await this.cryptoPaymentService.getTransactionHistory(
      userId,
      currency,
      status,
    );

    this.logger.debug('Controller response:', result);

    return result;
  }

  @Get('test-wallet-transactions')
  @UseGuards(JwtAuthGuard)
  async testWalletTransactions(@CurrentUser() userId: number) {
    const wallet = await this.databaseService.prisma.cryptoWallet.findFirst({
      where: { userId },
    });

    const transactions =
      await this.databaseService.prisma.cryptoTransaction.findMany({
        where: {
          walletId: wallet?.id,
        },
        include: {
          wallet: true,
        },
      });

    return {
      success: true,
      debug: {
        userId,
        walletFound: !!wallet,
        wallet,
        transactionCount: transactions.length,
        transactions,
      },
    };
  }

  @Get('payment/:paymentId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get payment details' })
  @ApiResponse({
    status: 200,
    description: 'Payment details retrieved successfully',
  })
  @ApiParam({ name: 'paymentId', type: 'string', description: 'Payment ID' })
  async getPaymentDetails(
    @CurrentUser() userId: number,
    @Param('paymentId') paymentId: string,
  ) {
    try {
      return await this.cryptoPaymentService.getPaymentDetails(
        userId,
        parseInt(paymentId),
      );
    } catch (error) {
      throw new HttpException(
        error.message || 'Failed to retrieve payment details',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('balance/:currency')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get wallet balance' })
  @ApiResponse({
    status: 200,
    description: 'Balance retrieved successfully',
  })
  @ApiParam({
    name: 'currency',
    enum: CryptoCurrency,
    description: 'Cryptocurrency type (BTC, ETH)',
  })
  async getBalance(
    @CurrentUser() userId: number,
    @Param('currency') currency: CryptoCurrency,
  ) {
    try {
      return await this.cryptoPaymentService.getBalance(userId, currency);
    } catch (error) {
      throw new HttpException(
        error.message || 'Failed to retrieve balance',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('wallet/:currency')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get or create user wallet for specific currency' })
  @ApiResponse({
    status: 200,
    description: 'Wallet retrieved successfully',
  })
  @ApiParam({
    name: 'currency',
    enum: CryptoCurrency,
    description: 'Cryptocurrency type (BTC, ETH)',
  })
  async getWallet(
    @CurrentUser() userId: number,
    @Param('currency') currency: CryptoCurrency,
  ) {
    try {
      return await this.cryptoPaymentService.getUserWallet(userId, currency);
    } catch (error) {
      throw new HttpException(
        error.message || 'Failed to retrieve wallet',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('debug/transactions')
  @UseGuards(JwtAuthGuard)
  async debugTransactions(@CurrentUser() userId: number) {
    const allTransactions =
      await this.databaseService.prisma.cryptoTransaction.findMany({
        where: {
          wallet: {
            userId: userId,
          },
        },
        include: {
          wallet: true,
        },
      });

    return {
      success: true,
      count: allTransactions.length,
      transactions: allTransactions,
    };
  }
}
