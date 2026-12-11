import type { Timestamp } from "./Timestamp";

export interface OrderItem {
  itemId: string;
  variantId: string;
  name: string;
  variantName: string;
  size: string;
  quantity: number;
  maxQuantity?: number;
  thumbnail: string;
  price: number;
  bPrice: number;
  discount: number;
}

export interface Customer {
  id?: string;
  name?: string;
  email?: string;
  phone?: string;
  address?: string;
  city?: string;
  zip?: string;
  shippingName?: string;
  shippingPhone?: string;
  shippingAddress?: string;
  shippingCity?: string;
  shippingZip?: string;
}

export interface Payment {
  id: string;
  amount: number;
  paymentMethodId: string;
  paymentMethod: string;
  referenceId?: string;
}

export interface Order {
  userId: string | null;
  orderId: string;
  paymentId: string;
  items: OrderItem[];
  paymentStatus: string;
  paymentMethod: string;
  paymentMethodId: string;
  total: number;
  paidAmount?: number;
  refundedAmount?: number;
  netTotal?: number;
  balanceDue?: number;
  invoiceLocked?: boolean;
  status: string;
  shippingFee: number;
  transactionFeeCharge: number;
  fee: number;
  customer?: Customer;
  deliveryInstructions?: string;
  discount: number;
  from: string;
  stockId?: string;
  allowedActions?: string[];
  returns?: any[];
  creditNotes?: any[];
  exchanges?: any[];
  deliveryAddress?: {
    address?: string;
    city?: string;
    postalCode?: string;
    state?: string;
    [key: string]: any;
  };
  paymentReceived?: Payment[];

  // Promotion & Coupon tracking
  couponCode?: string;
  appliedCouponId?: string | null;
  appliedPromotionId?: string | null;
  appliedPromotionIds?: string[];
  couponDiscount?: number;
  promotionDiscount?: number;

  // Order Tracking
  courier?: string;
  trackingNumber?: string;
  estimatedDelivery?: Timestamp | string;
  statusHistory?: { status: string; date: Timestamp | string }[];

  restockedAt?: Timestamp | string;
  restocked?: boolean;
  cleanupProcessed?: boolean;

  // Anti-Spam & Risk Protection
  riskStatus?: "NORMAL" | "HIGH_RISK";
  ipqsFraudScore?: number;
  ipqsRiskLevel?: string;
  ipqsLineType?: string;
  ipqsReasons?: string[];
  deliveryFeePrepaid?: boolean;
  deliveryFeeTxnId?: string;

  createdAt: Timestamp | string;
  updatedAt: Timestamp | string;
}
