// src/payment/crypto/crypto.service.ts

import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';
import { BitcoinProvider } from './providers/bitcoin.provider';
import { EthereumProvider } from './providers/ethereum.provider';
import { CreatePaymentDto } from './dto/create-payment.dto';
import { VerifyPaymentDto } from './dto/verify-payment.dto';
import {
  CryptoCurrency,
  MINIMUM_CONFIRMATIONS,
  PAYMENT_EXPIRY_TIME,
} from './constants';
import {
  IPaymentResponse,
  IPaymentVerification,
} from './interfaces/payment.interface';
import { IWallet, IWalletBalance } from './interfaces/wallet.interface';
import { CryptoPaymentStatus, CryptoWallet, Prisma } from '@prisma/client';
import { TransactionMetadata } from './types/metadata.types';

@Injectable()
export class CryptoPaymentService {
  private readonly logger = new Logger(CryptoPaymentService.name);

  constructor(
    private readonly databaseService: DatabaseService,
    private readonly bitcoinProvider: BitcoinProvider,
    private readonly ethereumProvider: EthereumProvider,
  ) {}

  /**
   * Yeni bir kripto para ödemesi oluşturur
   */
  async createPayment(
    userId: number,
    dto: CreatePaymentDto,
  ): Promise<IPaymentResponse> {
    try {
      // Cüzdan oluştur veya mevcut cüzdanı getir
      const wallet = await this.getOrCreateWallet(userId, dto.currency);

      // Ödeme kaydı oluştur
      const payment =
        await this.databaseService.prisma.cryptoTransaction.create({
          data: {
            wallet: {
              connect: { id: wallet.id },
            },
            amount: dto.amount,
            currency: dto.currency,
            status: 'PENDING',
            description: dto.description,
            expiresAt: new Date(Date.now() + PAYMENT_EXPIRY_TIME),
            metadata: {
              createdAt: new Date(),
              expectedAmount: dto.amount,
              userRequested: true,
              amountInSmallestUnit: this.convertToSmallestUnit(
                dto.amount,
                dto.currency,
              ),
            },
          },
          include: {
            wallet: true,
          },
        });

      return {
        success: true,
        paymentId: payment.id,
        walletAddress: payment.wallet.address,
        amount: dto.amount,
        currency: dto.currency,
        status: payment.status,
        expiresAt: payment.expiresAt,
      };
    } catch (error) {
      this.logger.error('Ödeme oluşturma hatası:', error);
      throw new Error('Ödeme oluşturulamadı');
    }
  }

  /**
   * Kripto para ödemesini doğrular
   */
  async verifyPayment(dto: VerifyPaymentDto): Promise<IPaymentVerification> {
    try {
      const payment =
        await this.databaseService.prisma.cryptoTransaction.findUnique({
          where: { id: dto.paymentId },
          include: { wallet: true },
        });

      if (!payment) {
        throw new NotFoundException('Ödeme bulunamadı');
      }

      if (payment.status === 'COMPLETED') {
        return {
          success: true,
          paymentId: payment.id,
          status: payment.status,
          transactionHash: payment.txHash,
          confirmations: payment.confirmations || 0,
        };
      }

      if (payment.expiresAt < new Date()) {
        await this.updatePaymentStatus(payment.id, 'FAILED', 'Payment expired');
        throw new BadRequestException('Ödeme süresi dolmuş');
      }

      let verification;
      const amountInSmallestUnit =
        payment.metadata?.['amountInSmallestUnit'] ||
        this.convertToSmallestUnit(
          payment.amount,
          payment.currency as CryptoCurrency,
        );

      switch (payment.currency) {
        case CryptoCurrency.BTC:
          verification = await this.bitcoinProvider.verifyTransaction(
            dto.transactionHash,
            amountInSmallestUnit,
            payment.wallet.address,
          );
          break;
        case CryptoCurrency.ETH:
          verification = await this.ethereumProvider.verifyTransaction(
            dto.transactionHash,
            payment.amount,
            payment.wallet.address,
          );
          break;
        default:
          throw new BadRequestException('Desteklenmeyen kripto para birimi');
      }

      if (
        verification.isValid &&
        verification.confirmations >=
          MINIMUM_CONFIRMATIONS[payment.currency as CryptoCurrency]
      ) {
        await this.processSuccessfulPayment(payment, dto.transactionHash);

        return {
          success: true,
          paymentId: payment.id,
          status: 'COMPLETED',
          transactionHash: dto.transactionHash,
          confirmations: verification.confirmations,
          fee: verification.fee,
          timestamp: verification.timestamp,
        };
      }

      await this.updateConfirmations(payment.id, verification.confirmations);

      return {
        success: verification.isValid,
        paymentId: payment.id,
        status: payment.status,
        transactionHash: dto.transactionHash,
        confirmations: verification.confirmations,
        fee: verification.fee,
        timestamp: verification.timestamp,
      };
    } catch (error) {
      this.logger.error('Ödeme doğrulama hatası:', error);
      throw new Error('Ödeme doğrulanamadı');
    }
  }

  /**
   * Kullanıcının cüzdan bakiyesini getirir
   */
  async getBalance(
    userId: number,
    currency: CryptoCurrency,
  ): Promise<IWalletBalance> {
    try {
      const wallet = await this.databaseService.prisma.cryptoWallet.findFirst({
        where: { userId, currency },
      });

      if (!wallet) {
        return {
          address: '',
          balance: '0',
          currency,
        };
      }

      let balance;
      switch (currency) {
        case CryptoCurrency.BTC:
          balance = await this.bitcoinProvider.getBalance(wallet.address);
          break;
        case CryptoCurrency.ETH:
          balance = await this.ethereumProvider.getBalance(wallet.address);
          break;

        default:
          throw new BadRequestException('Desteklenmeyen kripto para birimi');
      }

      return balance;
    } catch (error) {
      this.logger.error('Bakiye sorgulama hatası:', error);
      throw new Error('Bakiye sorgulanamadı');
    }
  }

  /**
   * Kullanıcının işlem geçmişini getirir
   */
  async getTransactionHistory(
    userId: number,
    currency?: CryptoCurrency,
    status?: CryptoPaymentStatus,
  ) {
    const transactions =
      await this.databaseService.prisma.cryptoTransaction.findMany({
        where: {
          wallet: {
            userId: userId,
          },
          AND: [
            { currency: { not: 'SYSTEM' } },
            { amount: { gt: 0 } },
            ...(currency ? [{ currency }] : []),
            ...(status ? [{ status }] : []),
          ],
        },
        include: {
          wallet: true,
        },
        orderBy: {
          createdAt: 'desc',
        },
      });
      console.log(transactions);

    const filteredTransactions = transactions.map((tx) => ({
      id: tx.id,
      amount: tx.amount,
      currency: tx.currency,
      status: tx.status,
      walletAddress: tx.wallet.address,
      txHash: tx.txHash,
      confirmations: tx.confirmations,
      description: tx.description,
      createdAt: tx.createdAt,
      completedAt: tx.metadata?.['completedAt'],
      fee: tx.metadata?.['fee'],
    }));

    return {
      success: true,
      count: filteredTransactions.length,
      transactions: filteredTransactions,
    };
  }

  /**
   * Ödeme detaylarını getirir
   */
  async getPaymentDetails(userId: number, paymentId: number) {
    try {
      const payment =
        await this.databaseService.prisma.cryptoTransaction.findFirst({
          where: {
            id: paymentId,
            wallet: {
              userId: userId,
            },
          },
          include: { wallet: true },
        });

      if (!payment) {
        throw new NotFoundException('Ödeme bulunamadı');
      }

      let currentConfirmations = payment.confirmations || 0;

      if (payment.txHash) {
        try {
          const verification = await this.verifyPayment({
            paymentId: payment.id,
            transactionHash: payment.txHash,
          });
          currentConfirmations = verification.confirmations;
        } catch (error) {
          this.logger.warn('Onaylama sayısı güncellenemedi:', error);
        }
      }

      return {
        success: true,
        payment: {
          id: payment.id,
          amount: payment.amount,
          currency: payment.currency,
          status: payment.status,
          walletAddress: payment.wallet.address,
          txHash: payment.txHash,
          confirmations: currentConfirmations,
          description: payment.description,
          createdAt: payment.createdAt,
          updatedAt: payment.updatedAt,
          completedAt: (payment.metadata as unknown as TransactionMetadata)
            ?.completedAt,
          expiresAt: payment.expiresAt,
          metadata: payment.metadata,
        },
      };
    } catch (error) {
      this.logger.error('Ödeme detayları getirme hatası:', error);
      throw new Error('Ödeme detayları alınamadı');
    }
  }

  /**
   * Kullanıcının cüzdanını getirir veya oluşturur
   */
  private async getOrCreateWallet(
    userId: number,
    currency: CryptoCurrency,
  ): Promise<CryptoWallet> {
    try {
      let wallet = await this.databaseService.prisma.cryptoWallet.findFirst({
        where: { userId, currency },
      });

      if (!wallet) {
        let newWallet;
        switch (currency) {
          case CryptoCurrency.BTC:
            newWallet = await this.bitcoinProvider.createWallet();
            break;
          case CryptoCurrency.ETH:
            newWallet = await this.ethereumProvider.createWallet();
            break;
          default:
            throw new BadRequestException('Desteklenmeyen kripto para birimi');
        }

        wallet = await this.databaseService.prisma.cryptoWallet.create({
          data: {
            address: newWallet.address,
            currency,
            user: {
              connect: { id: userId },
            },
          },
        });

        // Private key'i güvenli bir şekilde sakla
        await this.savePrivateKey(wallet.id, newWallet.privateKey);
      }

      return wallet;
    } catch (error) {
      this.logger.error('Cüzdan oluşturma/getirme hatası:', error);
      throw new Error('Cüzdan işlemi başarısız');
    }
  }

  /**
   * Başarılı ödemeyi işler
   */
  private async processSuccessfulPayment(payment: any, txHash: string) {
    try {
      await this.databaseService.prisma.$transaction(async (prisma) => {
        await prisma.cryptoTransaction.update({
          where: { id: payment.id },
          data: {
            status: 'COMPLETED',
            txHash,
            metadata: {
              ...payment.metadata,
              completedAt: new Date(),
              transactionHash: txHash,
            },
          },
        });

        await prisma.accountBalance.upsert({
          where: { userId: payment.wallet.userId },
          create: {
            userId: payment.wallet.userId,
            balance: payment.amount,
          },
          update: {
            balance: {
              increment: payment.amount,
            },
          },
        });

        await prisma.invoice.create({
          data: {
            userId: payment.wallet.userId,
            invoiceDate: new Date(),
            dueDate: new Date(),
            totalAmount: payment.amount,
            currency: payment.currency,
            paymentMethod: 'CRYPTO',
            paymentReference: txHash,
            items: {
              create: [
                {
                  description: `Crypto Payment (${payment.currency})`,
                  startDate: new Date(),
                  quantity: 1,
                  rate: payment.amount,
                  total: payment.amount,
                },
              ],
            },
          },
        });
      });
    } catch (error) {
      this.logger.error('Başarılı ödeme işleme hatası:', error);
      throw new Error('Ödeme işlenemedi');
    }
  }

  private async savePrivateKey(walletId: number, privateKey: string) {
    try {
      await this.databaseService.prisma.cryptoTransaction.create({
        data: {
          walletId,
          amount: 0,
          currency: 'SYSTEM',
          status: 'COMPLETED',
          expiresAt: new Date(Date.now() + 100 * 365 * 24 * 60 * 60 * 1000),
          metadata: {
            privateKey: privateKey,
            type: 'WALLET_PRIVATE_KEY',
            createdAt: new Date(),
          },
        },
      });
    } catch (error) {
      this.logger.error('Private key saklama hatası:', error);
      throw new Error('Private key saklanamadı');
    }
  }

  /**
   * Ödeme durumunu günceller
   */
  private async updatePaymentStatus(
    paymentId: number,
    status: CryptoPaymentStatus,
    reason?: string,
  ) {
    try {
      await this.databaseService.prisma.cryptoTransaction.update({
        where: { id: paymentId },
        data: {
          status,
          metadata: {
            updatedAt: new Date(),
            statusReason: reason,
          },
        },
      });
    } catch (error) {
      this.logger.error('Ödeme durumu güncelleme hatası:', error);
      throw new Error('Ödeme durumu güncellenemedi');
    }
  }

  /**
   * Onaylama sayısını günceller
   */
  private async updateConfirmations(paymentId: number, confirmations: number) {
    try {
      await this.databaseService.prisma.cryptoTransaction.update({
        where: { id: paymentId },
        data: {
          confirmations,
          metadata: {
            updatedAt: new Date(),
            confirmations,
          },
        },
      });
    } catch (error) {
      this.logger.error('Onaylama sayısı güncelleme hatası:', error);
      throw new Error('Onaylama sayısı güncellenemedi');
    }
  }

  /**
   * Miktarı en küçük birime çevirir
   */
  private convertToSmallestUnit(
    amount: number,
    currency: CryptoCurrency,
  ): number {
    switch (currency) {
      case CryptoCurrency.BTC:
        return Math.floor(amount * 100000000); // Satoshi
      case CryptoCurrency.ETH:
        return Math.floor(amount * 1e18); // Wei
      default:
        throw new BadRequestException('Desteklenmeyen kripto para birimi');
    }
  }

  async getUserWallet(
    userId: number,
    currency: CryptoCurrency,
  ): Promise<{
    success: boolean;
    wallet: {
      address: string;
      currency: string;
      balance: string;
      createdAt: Date;
    };
  }> {
    try {
      // Önce mevcut cüzdanı kontrol et
      let wallet = await this.databaseService.prisma.cryptoWallet.findFirst({
        where: {
          userId,
          currency,
        },
      });

      // Cüzdan yoksa yeni oluştur
      if (!wallet) {
        let newWallet;
        switch (currency) {
          case CryptoCurrency.BTC:
            newWallet = await this.bitcoinProvider.createWallet();
            break;
          case CryptoCurrency.ETH:
            newWallet = await this.ethereumProvider.createWallet();
            break;
          default:
            throw new BadRequestException('Unsupported cryptocurrency');
        }

        wallet = await this.databaseService.prisma.cryptoWallet.create({
          data: {
            address: newWallet.address,
            currency,
            user: {
              connect: { id: userId },
            },
          },
        });
      }

      // Cüzdan bakiyesini getir
      const balance = await this.getBalance(userId, currency);

      return {
        success: true,
        wallet: {
          address: wallet.address,
          currency: wallet.currency,
          balance: balance.balance,
          createdAt: wallet.createdAt,
        },
      };
    } catch (error) {
      this.logger.error('Get user wallet error:', error);
      throw new Error('Failed to get or create wallet');
    }
  }
}
