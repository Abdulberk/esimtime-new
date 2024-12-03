export interface CoinbaseModuleOptions {
  apiKey: string;
  webhookSecret: string;
  options?: {
    environment?: 'production' | 'test';
  };
}
