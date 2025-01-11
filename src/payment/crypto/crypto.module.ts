// src/payment/crypto/crypto.module.ts

import { Module } from '@nestjs/common';
import { CryptoPaymentController } from './crypto.controller';
import { CryptoPaymentService } from './crypto.service';
import { BitcoinProvider } from './providers/bitcoin.provider';
import { EthereumProvider } from './providers/ethereum.provider';
import { DatabaseModule } from '../../database/database.module';
import { JwtModule } from '@nestjs/jwt';

@Module({
  imports: [DatabaseModule, JwtModule.register({})],
  controllers: [CryptoPaymentController],
  providers: [CryptoPaymentService, BitcoinProvider, EthereumProvider],
  exports: [CryptoPaymentService],
})
export class CryptoPaymentModule {}
