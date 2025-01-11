// src/payment/crypto/providers/bitcoin.provider.ts

import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as bitcoin from 'bitcoinjs-lib';
import axios, { AxiosInstance } from 'axios';
import { IWallet, IWalletBalance } from '../interfaces/wallet.interface';
import { CryptoCurrency } from '../constants';
import ECPairFactory from 'ecpair';
import * as ecc from 'tiny-secp256k1';
import {
  BitcoinTransaction,
  BitcoinUtxo,
  BitcoinFees,
  BitcoinAddress,
  BitcoinTransactionVerification,
} from '../types/bitcoin.types';
import { Signer } from 'bitcoinjs-lib';

const ECPair = ECPairFactory(ecc);

function createSigner(keyPair: any): Signer {
  return {
    publicKey: Buffer.from(keyPair.publicKey),
    sign: (hash: Buffer): Buffer => {
      const sig = keyPair.sign(hash);
      return Buffer.from(sig);
    },
  };
}

@Injectable()
export class BitcoinProvider {
  private readonly network: bitcoin.networks.Network;
  private readonly apiUrl: string;
  private readonly apiClient: AxiosInstance;
  private readonly logger = new Logger(BitcoinProvider.name);
  private readonly minimumConfirmations: number = 3;

  constructor(private readonly configService: ConfigService) {
    // Network seçimi (signet, testnet veya mainnet)
    const networkType = this.configService.get<string>('BTC_NETWORK', 'signet');
    this.network = this.getNetwork(networkType);

    // API URL'i
    this.apiUrl = this.getApiUrl(networkType);

    // Axios instance
    this.apiClient = axios.create({
      baseURL: this.apiUrl,
      timeout: 10000,
    });
  }

  /**
   * Network tipine göre Bitcoin network'ünü döndürür
   */
  private getNetwork(networkType: string): bitcoin.networks.Network {
    switch (networkType.toLowerCase()) {
      case 'mainnet':
        return bitcoin.networks.bitcoin;
      case 'testnet':
      case 'signet':
        return bitcoin.networks.testnet;
      default:
        throw new Error(`Desteklenmeyen network tipi: ${networkType}`);
    }
  }

  /**
   * Network tipine göre API URL'ini döndürür
   */
  private getApiUrl(networkType: string): string {
    switch (networkType.toLowerCase()) {
      case 'mainnet':
        return 'https://mempool.space/api';
      case 'testnet':
        return 'https://mempool.space/testnet/api';
      case 'signet':
        return 'https://mempool.space/signet/api';
      default:
        throw new Error(`Desteklenmeyen network tipi: ${networkType}`);
    }
  }

  /**
   * Yeni bir Bitcoin cüzdanı oluşturur
   */
  async createWallet(): Promise<IWallet> {
    try {
      const keyPair = ECPair.makeRandom({ network: this.network });
      const pubkeyBuffer = Buffer.from(keyPair.publicKey);

      const { address } = bitcoin.payments.p2wpkh({
        pubkey: pubkeyBuffer,
        network: this.network,
      });

      if (!address) {
        throw new Error('Bitcoin adresi oluşturulamadı');
      }

      return {
        address,
        privateKey: keyPair.toWIF(),
        currency: CryptoCurrency.BTC,
        userId: 0,
      };
    } catch (error) {
      this.logger.error('Bitcoin cüzdan oluşturma hatası:', error);
      throw new Error('Bitcoin cüzdanı oluşturulamadı');
    }
  }

  /**
   * Private key'den adres oluşturur
   */
  getAddressFromPrivateKey(wif: string): string {
    try {
      const keyPair = ECPair.fromWIF(wif, this.network);
      const pubkeyBuffer = Buffer.from(keyPair.publicKey);

      const { address } = bitcoin.payments.p2wpkh({
        pubkey: pubkeyBuffer,
        network: this.network,
      });

      if (!address) {
        throw new Error("Private key'den adres oluşturulamadı");
      }

      return address;
    } catch (error) {
      this.logger.error("Private key'den adres oluşturma hatası:", error);
      throw new Error('Adres oluşturulamadı');
    }
  }

  /**
   * Adres bakiyesini kontrol eder
   */
  async getBalance(address: string): Promise<IWalletBalance> {
    try {
      const response = await this.apiClient.get<BitcoinAddress>(
        `/address/${address}`,
      );

      const balanceInSatoshis =
        response.data.chain_stats.funded_txo_sum -
        response.data.chain_stats.spent_txo_sum;

      const balanceInBtc = balanceInSatoshis / 100000000;

      return {
        address,
        balance: balanceInBtc.toString(),
        currency: CryptoCurrency.BTC,
      };
    } catch (error) {
      this.logger.error('Bakiye sorgulama hatası:', error);
      throw new Error('Bakiye sorgulanamadı');
    }
  }

  /**
   * İşlem oluşturur ve imzalar
   */
  async createTransaction(
    fromWIF: string,
    toAddress: string,
    amountInSatoshis: number,
    feeRate?: number,
  ): Promise<string> {
    try {
      const keyPair = ECPair.fromWIF(fromWIF, this.network);
      const pubkeyBuffer = Buffer.from(keyPair.publicKey);
      const signer = createSigner(keyPair); // ECPair'i Signer'a dönüştür

      const { address: fromAddress } = bitcoin.payments.p2wpkh({
        pubkey: pubkeyBuffer,
        network: this.network,
      });

      // UTXO'ları al
      const utxos = await this.getAddressUtxos(fromAddress!);

      if (utxos.length === 0) {
        throw new Error('Kullanılabilir UTXO bulunamadı');
      }

      // Fee rate'i al
      if (!feeRate) {
        const fees = await this.estimateFee();
        feeRate = fees.fastestFee;
      }

      // İşlem oluştur
      const psbt = new bitcoin.Psbt({ network: this.network });

      let totalInput = 0;
      // Input'ları ekle
      for (const utxo of utxos) {
        if (!utxo.status.confirmed) continue;

        totalInput += utxo.value;
        psbt.addInput({
          hash: utxo.txid,
          index: utxo.vout,
          witnessUtxo: {
            script: bitcoin.payments.p2wpkh({
              pubkey: pubkeyBuffer,
              network: this.network,
            }).output!,
            value: utxo.value,
          },
        });
      }

      // Tahmini işlem boyutu
      const estimatedSize = utxos.length * 148 + 34 + 10;
      const estimatedFee = estimatedSize * feeRate;

      if (totalInput < amountInSatoshis + estimatedFee) {
        throw new Error('Yetersiz bakiye');
      }

      // Output'ları ekle
      psbt.addOutput({
        address: toAddress,
        value: amountInSatoshis,
      });

      // Para üstü
      const change = totalInput - amountInSatoshis - estimatedFee;
      if (change > 546) {
        psbt.addOutput({
          address: fromAddress!,
          value: change,
        });
      }

      // İşlemi imzala
      psbt.signAllInputs(signer); // Signer'ı kullan
      psbt.finalizeAllInputs();

      return psbt.extractTransaction().toHex();
    } catch (error) {
      this.logger.error('İşlem oluşturma hatası:', error);
      throw new Error('İşlem oluşturulamadı: ' + error.message);
    }
  }

  /**
   * İşlemi yayınlar
   */
  async broadcastTransaction(txHex: string): Promise<string> {
    try {
      const response = await this.apiClient.post('/tx', txHex);
      return response.data; // txid
    } catch (error) {
      this.logger.error('İşlem yayınlama hatası:', error);
      throw new Error('İşlem yayınlanamadı');
    }
  }

  /**
   * İşlemi doğrular
   */
  async verifyTransaction(
    txHash: string,
    expectedAmount: number,
    recipientAddress: string,
  ): Promise<BitcoinTransactionVerification> {
    try {
      const tx = await this.getTransactionDetails(txHash);

      // İlgili çıktıyı bul
      const relevantOutput = tx.vout.find(
        (output) => output.scriptpubkey_address === recipientAddress,
      );

      if (!relevantOutput) {
        return { isValid: false, confirmations: 0 };
      }

      // Satoshi cinsinden karşılaştır
      const receivedAmount = relevantOutput.value;
      const isAmountCorrect = Math.abs(receivedAmount - expectedAmount) < 100; // 100 satoshi tolerans

      // Onaylama sayısını hesapla
      let confirmations = 0;
      if (tx.status.confirmed) {
        const tipHeight = await this.getCurrentBlockHeight();
        confirmations = tipHeight - tx.status.block_height! + 1;
      }

      return {
        isValid: isAmountCorrect,
        confirmations,
        fee: tx.fee,
        timestamp: tx.status.block_time,
        blockHeight: tx.status.block_height,
      };
    } catch (error) {
      this.logger.error('İşlem doğrulama hatası:', error);
      throw new Error('İşlem doğrulanamadı');
    }
  }

  /**
   * Tahmini işlem ücretlerini getirir
   */
  async estimateFee(): Promise<BitcoinFees> {
    try {
      const response = await this.apiClient.get<BitcoinFees>(
        '/v1/fees/recommended',
      );
      return response.data;
    } catch (error) {
      this.logger.error('Ücret tahmin hatası:', error);
      throw new Error('İşlem ücreti hesaplanamadı');
    }
  }

  /**
   * Adresin UTXO'larını getirir
   */
  private async getAddressUtxos(address: string): Promise<BitcoinUtxo[]> {
    try {
      const response = await this.apiClient.get<BitcoinUtxo[]>(
        `/address/${address}/utxo`,
      );
      return response.data;
    } catch (error) {
      this.logger.error('UTXO getirme hatası:', error);
      throw new Error("UTXO'lar alınamadı");
    }
  }

  /**
   * İşlem detaylarını getirir
   */
  async getTransactionDetails(txHash: string): Promise<BitcoinTransaction> {
    try {
      const response = await this.apiClient.get<BitcoinTransaction>(
        `/tx/${txHash}`,
      );
      return response.data;
    } catch (error) {
      this.logger.error('İşlem detayları getirme hatası:', error);
      throw new Error('İşlem detayları alınamadı');
    }
  }

  /**
   * Mevcut blok yüksekliğini getirir
   */
  private async getCurrentBlockHeight(): Promise<number> {
    try {
      const response = await this.apiClient.get<number>('/blocks/tip/height');
      return response.data;
    } catch (error) {
      this.logger.error('Blok yüksekliği getirme hatası:', error);
      throw new Error('Blok yüksekliği alınamadı');
    }
  }

  /**
   * Bitcoin adresini doğrular
   */
  validateAddress(address: string): boolean {
    try {
      bitcoin.address.toOutputScript(address, this.network);
      return true;
    } catch (error) {
      return false;
    }
  }

  /**
   * Test coin almak için faucet URL'ini döndürür
   */
  getFaucetUrl(): string {
    return 'https://signet.bc-2.jp/';
  }

  /**
   * Adres bilgilerini getirir
   */
  async getAddressInfo(address: string): Promise<BitcoinAddress> {
    try {
      const response = await this.apiClient.get<BitcoinAddress>(
        `/address/${address}`,
      );
      return response.data;
    } catch (error) {
      this.logger.error('Adres bilgisi getirme hatası:', error);
      throw new Error('Adres bilgisi alınamadı');
    }
  }

  /**
   * İşlem geçmişini getirir
   */
  async getTransactionHistory(address: string): Promise<BitcoinTransaction[]> {
    try {
      const response = await this.apiClient.get<BitcoinTransaction[]>(
        `/address/${address}/txs`,
      );
      return response.data;
    } catch (error) {
      this.logger.error('İşlem geçmişi getirme hatası:', error);
      throw new Error('İşlem geçmişi alınamadı');
    }
  }
}
