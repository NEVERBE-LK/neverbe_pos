import type { Order } from "@/model/Order";

/** Courier options aligned with ERP dispatch workflow. */
export const COURIER_OPTIONS = [
  { value: "Domex", label: "Domex Courier" },
  { value: "Pronto", label: "Pronto Lanka" },
  { value: "Grasshoppers", label: "Grasshoppers" },
  { value: "Fulfill", label: "Fulfill.lk" },
  { value: "Prompt Express", label: "Prompt Express" },
  { value: "Self Delivery", label: "Self Hand Delivery" },
  { value: "Other", label: "Other Courier Service" },
];

/** Status options permitted on POS (Payment Pending intentionally excluded). */
export const STATUS_FILTER_OPTIONS = [
  { value: "Processing", label: "Status: Processing" },
  { value: "Pending", label: "Status: Pending" },
  { value: "Shipped", label: "Status: Shipped" },
  { value: "Completed", label: "Status: Completed" },
  { value: "ALL", label: "Status: All (This Month)" },
];

/** Five-step website order lifecycle aligned with ERP OrderView. */
export const WEB_LIFECYCLE_STAGES = [
  { key: "pending", label: "Pending" },
  { key: "processing", label: "Processing" },
  { key: "shipped", label: "Shipped" },
  { key: "delivered", label: "Delivered" },
  { key: "completed", label: "Completed" },
] as const;

export function formatLKR(amount?: number | null): string {
  return `Rs. ${Number(amount || 0).toLocaleString()}`;
}

export function isCODOrder(paymentMethod?: string | null): boolean {
  const pm = (paymentMethod || "").toLowerCase();
  return pm.includes("cod") || pm.includes("cash on delivery");
}

/** Determine whether an order can still be confirmed or dispatched from POS. */
export function getOrderStageFlags(status?: string | null) {
  const stLower = (status || "").trim().toLowerCase();
  const isPendingStage = stLower === "pending";
  const isProcessingStage = stLower === "processing";
  return {
    stLower,
    isPendingStage,
    isProcessingStage,
    isReadOnlyAfterShipping: !isPendingStage && !isProcessingStage,
  };
}

/** Shared financial breakdown matching POSInvoicePDF & ERP financials. */
export function getOrderFinancialSummary(order: Order) {
  const items = order.items || [];
  const rawSubtotal = items.reduce(
    (sum, item) => sum + (item.price || 0) * (item.quantity || 0),
    0,
  );
  const itemDiscountTotal = items.reduce(
    (sum, item) => sum + (item.discount || 0) * (item.quantity || 0),
    0,
  );
  const shippingFee = order.shippingFee || 450;
  const isCOD = isCODOrder(order.paymentMethod);
  const isFeePrepaid = isCOD && !!order.deliveryFeePrepaid;
  const prepaidShipping = isFeePrepaid ? shippingFee : 0;
  const total = order.total || 0;
  const codBalanceDue = isFeePrepaid ? Math.max(0, total - prepaidShipping) : 0;

  return {
    rawSubtotal,
    itemDiscountTotal,
    shippingFee,
    couponDiscount: order.couponDiscount || 0,
    promotionDiscount: order.promotionDiscount || 0,
    extraFee: (order.transactionFeeCharge || 0) + (order.fee || 0),
    isCOD,
    isFeePrepaid,
    prepaidShipping,
    total,
    codBalanceDue,
  };
}
