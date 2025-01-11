// src/payment/crypto/interfaces/wallet.interface.ts

import { CryptoCurrency } from '../constants';

export interface IWallet {
  address: string;
  privateKey: string;
  currency: CryptoCurrency;
  userId: number;
}

export interface IWalletBalance {
  address: string;
  balance: string;
  currency: CryptoCurrency;
}

export interface IWalletResponse {
  success: boolean;
  wallet: {
    address: string;
    currency: string;
    balance: string;
    createdAt: Date;
  };
}
