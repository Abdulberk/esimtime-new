// src/cart/types/cart.types.ts
export interface CartItem {
  productId: number;
  quantity: number;
  price: number;
  name: string;
  image?: string;
  planType?: string;
  validityDays?: number;
  maxDataAllowance?: number;
  region?: string;
  templateGroup?: string;
  validCountry?: string[];
}

export interface Cart {
  items: CartItem[];
  total: number;
  itemCount: number;
}
