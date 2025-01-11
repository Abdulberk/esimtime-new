// src/payment/crypto/constants/index.ts

export enum CryptoCurrency {
  BTC = 'BTC',
  ETH = 'ETH',
}

export const MINIMUM_CONFIRMATIONS: Record<CryptoCurrency, number> = {
  [CryptoCurrency.BTC]: 3,
  [CryptoCurrency.ETH]: 12,
};

export const PAYMENT_EXPIRY_TIME = 3600000; // 1 saat

export const BITCOIN_CONSTANTS = {
  DUST_LIMIT: 546, // satoshi
  MAX_FEE: 100000, // satoshi
  DEFAULT_RBF: true,
  API_TIMEOUT: 10000,
};
