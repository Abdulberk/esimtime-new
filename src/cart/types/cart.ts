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
  appliedCoupon?: {
    code: string;
    discountAmount: number;
    discountType: string;
  };
  subtotal?: number;
}
