// src/payment/crypto/providers/ethereum.provider.ts

import { Injectable, Logger } from '@nestjs/common';
import Web3 from 'web3';
import { isAddress } from 'web3-utils';
import { ConfigService } from '@nestjs/config';
import { IWallet, IWalletBalance } from '../interfaces/wallet.interface';
import { CryptoCurrency } from '../constants';

@Injectable()
export class EthereumProvider {
  private readonly web3: Web3;
  private readonly logger = new Logger(EthereumProvider.name);
  private readonly minimumConfirmations: number;
  private readonly maxGasLimit: number;
  private readonly gasPriceMultiplier: number;
  private readonly network: string;

  constructor(private readonly configService: ConfigService) {
    const nodeUrl = this.configService.get<string>('ETH_NODE_URL');
    if (!nodeUrl) {
      throw new Error('ETH_NODE_URL is not configured');
    }

    this.web3 = new Web3(nodeUrl);
    this.network = this.configService.get<string>('ETH_NETWORK', 'sepolia');
    this.minimumConfirmations = this.configService.get<number>(
      'ETH_MIN_CONFIRMATIONS',
      12,
    );
    this.maxGasLimit = this.configService.get<number>(
      'ETH_MAX_GAS_LIMIT',
      300000,
    );
    this.gasPriceMultiplier = this.configService.get<number>(
      'ETH_GAS_PRICE_MULTIPLIER',
      1.1,
    );

    this.logger.log(`Ethereum Provider initialized on ${this.network} network`);
    this.checkConnection();
  }

  /**
   * Bağlantıyı kontrol et
   */
  private async checkConnection() {
    try {
      const [isConnected, networkId, blockNumber] = await Promise.all([
        this.web3.eth.net.isListening(),
        this.web3.eth.net.getId(),
        this.web3.eth.getBlockNumber(),
      ]);

      if (!isConnected) {
        throw new Error('Failed to connect to Ethereum network');
      }

      this.logger.log(
        `Connected to Ethereum network ${this.network} (ID: ${Number(networkId)}), Latest block: ${Number(blockNumber)}`,
      );
    } catch (error) {
      this.logger.error('Ethereum connection error:', error);
      throw new Error('Failed to establish Ethereum connection');
    }
  }

  /**
   * Yeni bir Ethereum cüzdanı oluşturur
   */
  async createWallet(): Promise<IWallet> {
    try {
      const account = this.web3.eth.accounts.create();

      if (!this.validateAddress(account.address)) {
        throw new Error('Generated invalid Ethereum address');
      }

      return {
        address: account.address,
        privateKey: account.privateKey,
        currency: CryptoCurrency.ETH,
        userId: 0,
      };
    } catch (error) {
      this.logger.error('Ethereum wallet creation error:', error);
      throw new Error('Failed to create Ethereum wallet');
    }
  }

  /**
   * Cüzdan bakiyesini kontrol eder
   */
  async getBalance(address: string): Promise<IWalletBalance> {
    try {
      if (!this.validateAddress(address)) {
        throw new Error('Invalid Ethereum address');
      }

      const balance = await this.web3.eth.getBalance(address);
      const balanceInEther = this.web3.utils.fromWei(balance, 'ether');

      return {
        address,
        balance: balanceInEther,
        currency: CryptoCurrency.ETH,
      };
    } catch (error) {
      this.logger.error('Ethereum balance check error:', error);
      throw new Error('Failed to get Ethereum balance');
    }
  }

  /**
   * İşlemi doğrular
   */
  async verifyTransaction(
    txHash: string,
    expectedAmount: number,
    recipientAddress: string,
  ): Promise<{
    isValid: boolean;
    confirmations: number;
    fee?: string;
    timestamp?: number;
  }> {
    try {
      const [tx, currentBlock] = await Promise.all([
        this.web3.eth.getTransaction(txHash),
        this.web3.eth.getBlockNumber(),
      ]);

      if (!tx) {
        return { isValid: false, confirmations: 0 };
      }

      if (tx.to?.toLowerCase() !== recipientAddress.toLowerCase()) {
        this.logger.warn(
          `Address mismatch. Expected: ${recipientAddress}, Got: ${tx.to}`,
        );
        return { isValid: false, confirmations: 0 };
      }

      if (!tx.blockNumber) {
        return { isValid: false, confirmations: 0 };
      }

      const confirmations = Number(currentBlock) - Number(tx.blockNumber);
      const receivedAmount = parseFloat(
        this.web3.utils.fromWei(tx.value.toString(), 'ether'),
      );
      const isAmountCorrect =
        Math.abs(receivedAmount - expectedAmount) < 0.0001;

      const receipt = await this.web3.eth.getTransactionReceipt(txHash);
      if (!receipt.status) {
        this.logger.warn(`Transaction failed: ${txHash}`);
        return { isValid: false, confirmations };
      }

      const block = await this.web3.eth.getBlock(tx.blockNumber);
      const gasUsed = receipt.gasUsed;
      const gasPrice = tx.gasPrice;
      const fee = this.web3.utils.fromWei(
        (BigInt(gasUsed) * BigInt(gasPrice)).toString(),
        'ether',
      );

      return {
        isValid: Boolean(isAmountCorrect && receipt.status),
        confirmations,
        fee,
        timestamp: Number(block.timestamp),
      };
    } catch (error) {
      this.logger.error('Ethereum transaction verification error:', error);
      return { isValid: false, confirmations: 0 };
    }
  }

  /**
   * Gas ücretini tahmin eder
   */
  async estimateGas(
    fromAddress: string,
    toAddress: string,
    amount: string,
  ): Promise<{
    estimatedGas: string;
    gasPrice: string;
    totalFee: string;
    maxFeePerGas?: string;
    maxPriorityFeePerGas?: string;
  }> {
    try {
      if (
        !this.validateAddress(fromAddress) ||
        !this.validateAddress(toAddress)
      ) {
        throw new Error('Invalid Ethereum address');
      }

      const [gasPrice, gasLimit, block] = await Promise.all([
        this.web3.eth.getGasPrice(),
        this.web3.eth.estimateGas({
          from: fromAddress,
          to: toAddress,
          value: this.web3.utils.toWei(amount, 'ether'),
        }),
        this.web3.eth.getBlock('latest'),
      ]);

      if (Number(gasLimit) > this.maxGasLimit) {
        throw new Error(
          `Estimated gas (${gasLimit}) exceeds limit (${this.maxGasLimit})`,
        );
      }

      const adjustedGasPrice = Math.floor(
        Number(gasPrice) * this.gasPriceMultiplier,
      );
      const totalFee = (BigInt(adjustedGasPrice) * BigInt(gasLimit)).toString();

      // EIP-1559 gas fees
      const baseFeePerGas = block.baseFeePerGas || gasPrice;
      const maxPriorityFeePerGas = (
        BigInt(baseFeePerGas) / BigInt(4)
      ).toString();
      const maxFeePerGas = (BigInt(baseFeePerGas) * BigInt(2)).toString();

      return {
        estimatedGas: gasLimit.toString(),
        gasPrice: this.web3.utils.fromWei(adjustedGasPrice.toString(), 'gwei'),
        totalFee: this.web3.utils.fromWei(totalFee, 'ether'),
        maxFeePerGas: this.web3.utils.fromWei(maxFeePerGas, 'gwei'),
        maxPriorityFeePerGas: this.web3.utils.fromWei(
          maxPriorityFeePerGas,
          'gwei',
        ),
      };
    } catch (error) {
      this.logger.error('Gas estimation error:', error);
      throw new Error('Failed to estimate gas');
    }
  }

  /**
   * Private key'den adres oluşturur
   */
  getAddressFromPrivateKey(privateKey: string): string {
    try {
      if (!privateKey.startsWith('0x')) {
        privateKey = '0x' + privateKey;
      }
      const account = this.web3.eth.accounts.privateKeyToAccount(privateKey);
      return account.address;
    } catch (error) {
      this.logger.error('Private key to address conversion error:', error);
      throw new Error('Invalid private key');
    }
  }

  /**
   * Ethereum adresini doğrular
   */
  validateAddress(address: string): boolean {
    return isAddress(address);
  }

  /**
   * Network durumunu kontrol eder
   */
  async getNetworkStatus(): Promise<{
    isConnected: boolean;
    networkId: number;
    blockNumber: number;
    gasPrice: string;
    peers: number;
  }> {
    try {
      const [isConnected, networkId, blockNumber, gasPrice, peers] =
        await Promise.all([
          this.web3.eth.net.isListening(),
          this.web3.eth.net.getId(),
          this.web3.eth.getBlockNumber(),
          this.web3.eth.getGasPrice(),
          this.web3.eth.net.getPeerCount(),
        ]);

      return {
        isConnected,
        networkId: Number(networkId),
        blockNumber: Number(blockNumber),
        gasPrice: this.web3.utils.fromWei(gasPrice, 'gwei'),
        peers: Number(peers),
      };
    } catch (error) {
      this.logger.error('Network status check error:', error);
      throw new Error('Failed to get network status');
    }
  }

  /**
   * İşlem durumunu kontrol eder
   */
  async getTransactionStatus(txHash: string): Promise<{
    status: boolean;
    confirmations: number;
    blockNumber?: number;
    timestamp?: number;
  }> {
    try {
      const [receipt, currentBlock] = await Promise.all([
        this.web3.eth.getTransactionReceipt(txHash),
        this.web3.eth.getBlockNumber(),
      ]);

      if (!receipt) {
        return { status: false, confirmations: 0 };
      }

      const block = await this.web3.eth.getBlock(receipt.blockNumber);

      return {
        status: Boolean(receipt.status),
        confirmations: Number(currentBlock) - Number(receipt.blockNumber),
        blockNumber: Number(receipt.blockNumber),
        timestamp: Number(block.timestamp),
      };
    } catch (error) {
      this.logger.error('Transaction status check error:', error);
      throw new Error('Failed to get transaction status');
    }
  }

  /**
   * Gaz fiyatlarını getirir
   */
  async getGasPrices(): Promise<{
    slow: string;
    standard: string;
    fast: string;
  }> {
    try {
      const gasPrice = await this.web3.eth.getGasPrice();
      const gasPriceInGwei = parseFloat(
        this.web3.utils.fromWei(gasPrice, 'gwei'),
      );

      return {
        slow: (gasPriceInGwei * 0.8).toFixed(2),
        standard: gasPriceInGwei.toFixed(2),
        fast: (gasPriceInGwei * 1.2).toFixed(2),
      };
    } catch (error) {
      this.logger.error('Gas price fetch error:', error);
      throw new Error('Failed to get gas prices');
    }
  }
}
