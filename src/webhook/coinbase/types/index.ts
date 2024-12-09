// src/webhook/coinbase/types.ts
export interface CoinbaseCharge {
  id: string;
  code: string;
  name: string;
  description: string;
  hosted_url: string;
  created_at: string;
  expires_at: string;
  metadata: {
    userId?: string;
    amount?: string;
    type?: string;
  };
  pricing: {
    local: {
      amount: string;
      currency: string;
    };
    crypto?: {
      amount: string;
      currency: string;
    };
  };
  payments: any[];
  addresses: {
    [key: string]: string;
  };
  status: string;
}

export interface CoinbaseEvent {
  id: string;
  type: string;
  data: CoinbaseCharge;
}
