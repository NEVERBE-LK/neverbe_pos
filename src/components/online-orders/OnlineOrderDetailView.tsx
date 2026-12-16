import React from "react";
import { Button, Image, Input, Select } from "antd";
import {
  IconArrowLeft,
  IconCheck,
  IconTruck,
  IconPrinter,
  IconPackage,
  IconUser,
  IconMapPin,
  IconPhone,
  IconMail,
  IconCreditCard,
  IconLock,
  IconAlertTriangle,
  IconShieldCheck,
  IconClock,
} from "@tabler/icons-react";
import type { Order } from "@/model/Order";
import { formatSLDate } from "@/utils/date";
import {
  COURIER_OPTIONS,
  WEB_LIFECYCLE_STAGES,
  getOrderFinancialSummary,
  getOrderStageFlags,
  formatLKR,
} from "./orderUtils";
import { OrderStatusBadge, PaymentStatusBadge } from "./OrderStatusBadges";
import { CopyButton } from "./CopyButton";
import { isTauriApp } from "@/lib/printer";

interface OnlineOrderDetailViewProps {
  order: Order;
  processingId: string | null;
  courier: string;
  trackingNumber: string;
  onCourierChange: (val: string) => void;
  onTrackingChange: (val: string) => void;
  onBack: () => void;
  onConfirmOrder: (order: Order) => void;
  onDispatchOrder: (order: Order) => void;
  onPrintSlip: (order: Order) => void;
}

/**
 * ERP OrderView-style full order process screen for POS Website Orders.
 * Allows confirmation (Pending -> Processing) and courier dispatch (Processing -> Shipped),
 * while strictly locking all post-shipping stages to read-only.
 */
export const OnlineOrderDetailView: React.FC<OnlineOrderDetailViewProps> = ({
  order,
  processingId,
  courier,
  trackingNumber,
  onCourierChange,
  onTrackingChange,
  onBack,
  onConfirmOrder,
  onDispatchOrder,
  onPrintSlip,
}) => {
  const desktopMode = isTauriApp();
  const { stLower, isPendingStage, isProcessingStage, isReadOnlyAfterShipping } =
    getOrderStageFlags(order.status);
  const {
    rawSubtotal,
    itemDiscountTotal,
    shippingFee,
    couponDiscount,
    promotionDiscount,
    extraFee,
    isCOD,
    isFeePrepaid,
    total,
    codBalanceDue,
  } = getOrderFinancialSummary(order);

  const webStepIndex = WEB_LIFECYCLE_STAGES.findIndex((s) => s.key === stLower);
  const isBusy = processingId === order.orderId;

  const customerName = order.customer?.name || order.customer?.shippingName || "";
  const shippingName = order.customer?.shippingName || order.customer?.name || "";
  const showSeparateShippingName =
    Boolean(shippingName) &&
    Boolean(customerName) &&
    shippingName.trim().toLowerCase() !== customerName.trim().toLowerCase();
  const customerPhone = order.customer?.phone || order.customer?.shippingPhone || "";
  const shippingPhone = order.customer?.shippingPhone || "";
  const showSeparateShippingPhone =
    Boolean(shippingPhone) && shippingPhone.trim() !== customerPhone.trim();
  const customerEmail = order.customer?.email || "";

  const shippingStreet =
    order.customer?.shippingAddress ||
    order.deliveryAddress?.address ||
    order.customer?.address ||
    "";
  const shippingCityZip = [
    order.customer?.shippingCity ||
      order.deliveryAddress?.city ||
      order.customer?.city,
    order.customer?.shippingZip ||
      order.deliveryAddress?.postalCode ||
      order.deliveryAddress?.state ||
      order.customer?.zip,
  ]
    .filter(Boolean)
    .join(", ");
  const shippingFullAddress = [shippingStreet, shippingCityZip]
    .filter(Boolean)
    .join(", ");

  const billingStreet = order.customer?.address || "";
  const billingCityZip = [order.customer?.city, order.customer?.zip]
    .filter(Boolean)
    .join(", ");
  const billingFullAddress = [billingStreet, billingCityZip]
    .filter(Boolean)
    .join(", ");

  const readOnlyTitle =
    stLower === "completed"
      ? "Order Completed & Fulfilled — Read Only"
      : `${order.status || "Shipped"} — Read Only (Locked After Shipping)`;

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-canvas">
      {/* Sub-Header Navigation Bar */}
      <div className="px-3.5 sm:px-6 py-2.5 sm:py-3 bg-card border-b border-card-border flex flex-wrap items-center justify-between gap-2.5 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold uppercase tracking-wider font-mono text-text-main bg-surface hover:bg-panel border border-card-border transition-colors cursor-pointer"
          >
            <IconArrowLeft size={15} />
            Back to Orders
          </button>
          <span className="hidden sm:inline text-border-strong">/</span>
          <span className="hidden sm:inline font-mono text-xs font-bold text-text-sub truncate">
            #{order.orderId?.toUpperCase()}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {desktopMode && (
            <Button
              onClick={() => onPrintSlip(order)}
              icon={<IconPrinter size={15} />}
              className="h-9 px-3.5 rounded-xl font-bold text-xs uppercase tracking-wider text-text-main bg-surface hover:bg-panel border-card-border font-mono"
            >
              Print Slip
            </Button>
          )}
          {isPendingStage && (
            <Button
              type="primary"
              loading={isBusy}
              onClick={() => onConfirmOrder(order)}
              icon={<IconCheck size={15} />}
              className="h-9 px-3.5 rounded-xl font-bold text-xs uppercase tracking-wider !bg-brand hover:!bg-brand-hover border-none font-mono"
            >
              Confirm Order
            </Button>
          )}
        </div>
      </div>

      {/* Main Scrollable Content */}
      <div className="flex-1 overflow-y-auto p-3.5 sm:p-6">
        <div className="max-w-7xl mx-auto space-y-4 sm:space-y-6">
          {/* ERP Order Identity & Lifecycle Stepper Card */}
          <div className="bg-card border border-card-border rounded-2xl p-4 sm:p-6 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex items-center gap-1 min-w-0">
                    <h3 className="text-lg sm:text-2xl font-extrabold text-text-main tracking-tight font-mono m-0">
                      #{order.orderId?.toUpperCase()}
                    </h3>
                    <CopyButton value={order.orderId} label="Order ID" />
                  </div>
                  <OrderStatusBadge status={order.status} />
                  <PaymentStatusBadge status={order.paymentStatus} />
                  <span className="px-2 py-0.5 rounded-full bg-surface border border-card-border text-[10px] font-bold uppercase tracking-wider text-text-sub font-mono">
                    {order.from || "Website"}
                  </span>
                </div>
                <p className="text-xs text-text-muted font-mono m-0">
                  Placed: {formatSLDate(order.createdAt) || "-"} • Payment:{" "}
                  {(order.paymentMethod || "COD").toUpperCase()}
                </p>
              </div>

              {isCOD && order.riskStatus === "HIGH_RISK" && (
                <div
                  className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-bold font-mono border shrink-0 ${
                    order.deliveryFeePrepaid
                      ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                      : "bg-rose-50 text-rose-800 border-rose-200"
                  }`}
                >
                  {order.deliveryFeePrepaid ? (
                    <IconShieldCheck size={16} />
                  ) : (
                    <IconAlertTriangle size={16} />
                  )}
                  <span>
                    HIGH RISK •{" "}
                    {order.deliveryFeePrepaid
                      ? `Delivery Fee Prepaid (${formatLKR(shippingFee)})`
                      : `Delivery Fee Pending (${formatLKR(shippingFee)})`}
                  </span>
                </div>
              )}
            </div>

            {/* Responsive 5-Step Website Lifecycle Tracker */}
            {webStepIndex >= 0 && (
              <div className="p-3 sm:p-4 rounded-xl bg-surface/80 border border-card-border">
                <div className="hidden sm:grid grid-cols-5 gap-2">
                  {WEB_LIFECYCLE_STAGES.map((stage, idx) => {
                    const isDone = idx < webStepIndex;
                    const isCurrent = idx === webStepIndex;
                    return (
                      <div key={stage.key} className="flex flex-col gap-1.5">
                        <div className="flex items-center gap-2">
                          <span
                            className={`w-6 h-6 rounded-full text-[11px] font-bold font-mono flex items-center justify-center shrink-0 transition-colors ${
                              isDone
                                ? "bg-emerald-600 text-white"
                                : isCurrent
                                  ? "bg-brand text-white"
                                  : "bg-panel text-text-muted"
                            }`}
                          >
                            {isDone ? <IconCheck size={13} /> : idx + 1}
                          </span>
                          <div
                            className={`h-0.5 flex-1 rounded-full ${
                              idx === WEB_LIFECYCLE_STAGES.length - 1
                                ? "bg-transparent"
                                : isDone
                                  ? "bg-emerald-500"
                                  : "bg-panel"
                            }`}
                          />
                        </div>
                        <span
                          className={`text-[11px] font-mono uppercase tracking-wider ${
                            isCurrent
                              ? "font-extrabold text-text-main"
                              : isDone
                                ? "font-bold text-emerald-700"
                                : "font-medium text-text-sub"
                          }`}
                        >
                          {stage.label}
                        </span>
                      </div>
                    );
                  })}
                </div>

                <div className="sm:hidden space-y-2">
                  <div className="flex items-center justify-between text-[11px] font-mono">
                    <span className="font-bold uppercase tracking-wider text-text-sub">
                      Stage {webStepIndex + 1} of {WEB_LIFECYCLE_STAGES.length}
                    </span>
                    <span className="font-extrabold uppercase text-text-main">
                      {WEB_LIFECYCLE_STAGES[webStepIndex]?.label}
                    </span>
                  </div>
                  <div className="grid grid-cols-5 gap-1.5">
                    {WEB_LIFECYCLE_STAGES.map((stage, idx) => (
                      <div
                        key={stage.key}
                        className={`h-1.5 rounded-full ${
                          idx < webStepIndex
                            ? "bg-emerald-600"
                            : idx === webStepIndex
                              ? "bg-brand"
                              : "bg-panel"
                        }`}
                      />
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Main 2-Column ERP Workspace */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 sm:gap-6 items-start">
            {/* LEFT COLUMN: Fulfillment Process + Items & Totals */}
            <div className="xl:col-span-8 space-y-4 sm:space-y-6 min-w-0">
              {/* Fulfillment Process / Dispatch Card */}
              <div className="bg-card border border-card-border rounded-2xl p-4 sm:p-6 shadow-xs space-y-4">
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-card-border">
                  <div className="flex items-center gap-2">
                    <IconTruck size={18} className="text-brand shrink-0" />
                    <h4 className="text-xs sm:text-sm font-bold uppercase tracking-wider font-mono m-0">
                      Fulfillment Process
                    </h4>
                  </div>
                  {isReadOnlyAfterShipping && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-surface border border-card-border text-[10px] font-mono font-bold uppercase text-text-sub">
                      <IconLock size={12} /> Read Only
                    </span>
                  )}
                </div>

                {isReadOnlyAfterShipping ? (
                  <div className="p-4 rounded-xl bg-surface border border-card-border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <div className="w-9 h-9 rounded-xl bg-brand text-white flex items-center justify-center shrink-0">
                        <IconLock size={18} />
                      </div>
                      <div className="space-y-1">
                        <p className="text-xs sm:text-sm font-bold text-text-main m-0">
                          {readOnlyTitle}
                        </p>
                        <p className="text-xs text-text-sub m-0 font-mono">
                          Courier: <strong>{order.courier || "—"}</strong>
                          {order.trackingNumber ? ` • Waybill / Ref: ${order.trackingNumber}` : ""}
                        </p>
                        <p className="text-[11px] text-text-muted m-0">
                          Post-shipping edits are locked in POS. View slip or use ERP for returns/adjustments.
                        </p>
                      </div>
                    </div>
                    {desktopMode && (
                      <Button
                        onClick={() => onPrintSlip(order)}
                        icon={<IconPrinter size={16} />}
                        className="h-10 px-4 rounded-xl font-bold text-xs uppercase tracking-wider text-text-main bg-card hover:bg-panel border-border-strong w-full sm:w-auto font-mono"
                      >
                        Print Slip
                      </Button>
                    )}
                  </div>
                ) : (
                  <div className="space-y-4">
                    {isPendingStage && (
                      <div className="p-3.5 rounded-xl bg-blue-50/70 border border-blue-200 text-xs text-blue-900 space-y-1">
                        <p className="font-bold m-0">Step 1: Confirm Website Order</p>
                        <p className="m-0 text-blue-800">
                          Confirming moves this order to <strong>Processing</strong> so courier
                          tracking can be assigned below.
                        </p>
                      </div>
                    )}

                    {isProcessingStage && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        <div className="space-y-1.5">
                          <label className="text-[10px] font-bold uppercase tracking-wider text-text-muted block font-mono">
                            Courier Partner
                          </label>
                          <Select
                            value={courier}
                            onChange={onCourierChange}
                            className="w-full h-11 text-xs font-bold"
                            options={COURIER_OPTIONS}
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-[10px] font-bold uppercase tracking-wider text-text-muted block font-mono">
                            Courier Tracking Reference <span className="text-red-600">*</span>
                          </label>
                          <Input
                            placeholder="e.g. DMX-984321..."
                            value={trackingNumber}
                            onChange={(e) => onTrackingChange(e.target.value)}
                            onPressEnter={() => onDispatchOrder(order)}
                            className="rounded-xl h-11 font-mono font-bold text-xs"
                          />
                        </div>
                      </div>
                    )}

                    <div className="flex flex-col sm:flex-row flex-wrap gap-2.5">
                      {isPendingStage && (
                        <Button
                          type="primary"
                          loading={isBusy}
                          onClick={() => onConfirmOrder(order)}
                          icon={<IconCheck size={18} />}
                          className="w-full sm:flex-1 h-11 rounded-xl font-bold text-xs uppercase tracking-widest text-white !bg-brand hover:!bg-brand-hover border-none font-mono"
                        >
                          CONFIRM ORDER
                        </Button>
                      )}
                      {isProcessingStage && (
                        <Button
                          type="primary"
                          loading={isBusy}
                          onClick={() => onDispatchOrder(order)}
                          icon={<IconTruck size={18} />}
                          className="w-full sm:flex-1 h-11 rounded-xl font-bold text-xs uppercase tracking-widest text-white !bg-brand hover:!bg-brand-hover border-none font-mono"
                        >
                          DISPATCH &amp; MARK SHIPPED
                        </Button>
                      )}
                      {desktopMode && (
                        <Button
                          onClick={() => onPrintSlip(order)}
                          icon={<IconPrinter size={18} />}
                          className="w-full sm:w-auto h-11 px-5 rounded-xl font-bold text-xs uppercase tracking-wider text-text-main hover:bg-panel border-border-strong font-mono"
                        >
                          Print Slip
                        </Button>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Order Items & Financial Breakdown Card */}
              <div className="bg-card border border-card-border rounded-2xl p-4 sm:p-6 shadow-xs space-y-4">
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-card-border">
                  <div className="flex items-center gap-2">
                    <IconPackage size={18} className="text-brand shrink-0" />
                    <h4 className="text-xs sm:text-sm font-bold uppercase tracking-wider font-mono m-0">
                      Order Items ({order.items?.length || 0})
                    </h4>
                  </div>
                  {(order.couponCode || promotionDiscount > 0) && (
                    <span className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-[10px] font-mono font-bold text-emerald-700 uppercase">
                      {order.couponCode ? `COUPON: ${order.couponCode}` : "PROMO APPLIED"}
                    </span>
                  )}
                </div>

                <Image.PreviewGroup>
                  <div className="divide-y divide-card-border">
                    {(order.items || []).map((item, idx) => {
                      const unitDiscount = item.discount || 0;
                      const unitNetPrice = (item.price || 0) - unitDiscount;
                      const lineTotal = unitNetPrice * (item.quantity || 0);
                      return (
                        <div
                          key={`${item.itemId}_${item.variantId}_${idx}`}
                          className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            {item.thumbnail ? (
                              <div className="w-12 h-12 rounded-xl overflow-hidden border border-card-border shrink-0 bg-surface">
                                <Image
                                  src={item.thumbnail}
                                  alt={item.name}
                                  width={48}
                                  height={48}
                                  className="object-cover"
                                />
                              </div>
                            ) : (
                              <div className="w-12 h-12 rounded-xl bg-surface border border-card-border flex items-center justify-center font-mono font-bold text-xs text-text-main shrink-0">
                                {item.quantity}x
                              </div>
                            )}
                          <div className="min-w-0 space-y-0.5">
                            <p className="font-bold text-xs sm:text-sm text-text-main leading-snug m-0 break-words">
                              {item.name}
                            </p>
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono text-text-sub">
                              <span>{item.variantName || "Standard"}</span>
                              {item.size && (
                                <span className="px-1.5 py-0.5 rounded bg-surface border border-card-border text-[10px] font-bold uppercase">
                                  Size {item.size}
                                </span>
                              )}
                              <span>
                                • {item.quantity} × {formatLKR(unitNetPrice)}
                              </span>
                              {unitDiscount > 0 && (
                                <span className="line-through text-text-muted">
                                  {formatLKR(item.price)}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <span className="font-mono font-bold text-xs sm:text-sm text-text-main shrink-0">
                          {formatLKR(lineTotal)}
                        </span>
                      </div>
                    );
                  })}
                  </div>
                </Image.PreviewGroup>

                {/* Totals Block */}
                <div className="pt-3.5 border-t-2 border-text-main space-y-1.5 text-xs">
                  <div className="flex justify-between text-text-sub font-mono">
                    <span>Items Subtotal (Gross)</span>
                    <span>{formatLKR(rawSubtotal)}</span>
                  </div>
                  {itemDiscountTotal > 0 && (
                    <div className="flex justify-between text-emerald-700 font-mono">
                      <span>Item Discounts</span>
                      <span>- {formatLKR(itemDiscountTotal)}</span>
                    </div>
                  )}
                  {promotionDiscount > 0 && (
                    <div className="flex justify-between text-emerald-700 font-mono">
                      <span>Promotion Discount</span>
                      <span>- {formatLKR(promotionDiscount)}</span>
                    </div>
                  )}
                  {couponDiscount > 0 && (
                    <div className="flex justify-between text-emerald-700 font-mono">
                      <span>Coupon Discount{order.couponCode ? ` (${order.couponCode})` : ""}</span>
                      <span>- {formatLKR(couponDiscount)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-text-sub font-mono">
                    <span>Shipping Fee</span>
                    <span>{formatLKR(shippingFee)}</span>
                  </div>
                  {extraFee > 0 && (
                    <div className="flex justify-between text-text-sub font-mono">
                      <span>Transaction Fee</span>
                      <span>{formatLKR(extraFee)}</span>
                    </div>
                  )}
                  <div className="flex justify-between items-baseline pt-2 border-t border-card-border">
                    <span className="font-bold uppercase tracking-wider text-text-main font-mono">
                      Total Order Amount
                    </span>
                    <span className="font-extrabold text-lg sm:text-xl text-text-main font-mono">
                      {formatLKR(total)}
                    </span>
                  </div>
                  {isFeePrepaid && (
                    <>
                      <div className="flex justify-between text-emerald-700 font-bold font-mono">
                        <span>Prepaid Delivery Fee (Online)</span>
                        <span>- {formatLKR(shippingFee)}</span>
                      </div>
                      <div className="flex justify-between items-baseline pt-1.5 border-t border-dashed border-border-strong">
                        <span className="font-bold uppercase tracking-wider text-amber-800 font-mono">
                          COD Balance to Collect
                        </span>
                        <span className="font-extrabold text-base sm:text-lg text-amber-800 font-mono">
                          {formatLKR(codBalanceDue)}
                        </span>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* RIGHT COLUMN: Customer & Shipping + Logistics & History */}
            <div className="xl:col-span-4 space-y-4 sm:space-y-6 min-w-0">
              {/* Customer & Destination Card */}
              <div className="bg-card border border-card-border rounded-2xl p-4 sm:p-5 shadow-xs space-y-3.5">
                <div className="flex items-center gap-2 pb-2.5 border-b border-card-border">
                  <IconUser size={17} className="text-brand shrink-0" />
                  <h4 className="text-xs font-bold uppercase tracking-wider font-mono m-0">
                    Customer &amp; Delivery
                  </h4>
                </div>

                <div className="space-y-2.5 text-xs">
                  <div>
                    <span className="text-[10px] font-mono font-bold uppercase text-text-muted block">
                      Customer Name
                    </span>
                    <div className="flex items-center justify-between gap-2 min-w-0">
                      <p className="font-bold text-text-main m-0 text-sm break-words">
                        {customerName || "Guest"}
                      </p>
                      <CopyButton value={customerName} label="Customer name" />
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-text-main font-mono min-w-0">
                    <div className="flex items-center gap-2 min-w-0">
                      <IconPhone size={14} className="text-text-muted shrink-0" />
                      <span className="break-all">{customerPhone || "No phone"}</span>
                    </div>
                    <CopyButton value={customerPhone} label="Phone number" />
                  </div>

                  {customerEmail && (
                    <div className="flex items-center justify-between gap-2 text-text-sub font-mono min-w-0">
                      <div className="flex items-center gap-2 min-w-0">
                        <IconMail size={14} className="text-text-muted shrink-0" />
                        <span className="break-all">{customerEmail}</span>
                      </div>
                      <CopyButton value={customerEmail} label="Email" />
                    </div>
                  )}

                  <div className="pt-2.5 border-t border-card-border space-y-2">
                    <div className="flex items-start justify-between gap-2 min-w-0">
                      <div className="flex items-start gap-2 min-w-0">
                        <IconMapPin size={15} className="text-text-muted shrink-0 mt-0.5" />
                        <div className="space-y-0.5 min-w-0">
                          <span className="text-[10px] font-mono font-bold uppercase text-text-muted block">
                            Shipping Destination
                          </span>
                          {showSeparateShippingName && (
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="font-bold text-text-main break-words">
                                {shippingName}
                              </span>
                              <CopyButton value={shippingName} label="Recipient name" />
                            </div>
                          )}
                          {showSeparateShippingPhone && (
                            <div className="flex items-center gap-1.5 font-mono text-text-sub min-w-0">
                              <span className="break-all">{shippingPhone}</span>
                              <CopyButton value={shippingPhone} label="Shipping phone" />
                            </div>
                          )}
                          <p className="font-semibold text-text-main m-0 break-words">
                            {shippingFullAddress || "No shipping address"}
                          </p>
                        </div>
                      </div>
                      <CopyButton value={shippingFullAddress} label="Shipping address" />
                    </div>

                    {billingFullAddress && (
                      <div className="pl-[23px] flex items-start justify-between gap-2 min-w-0">
                        <div className="min-w-0">
                          <span className="text-[10px] font-mono font-bold uppercase text-text-muted block">
                            Billing Address
                          </span>
                          <p className="text-text-sub m-0 break-words">
                            {billingFullAddress}
                          </p>
                        </div>
                        <CopyButton value={billingFullAddress} label="Billing address" />
                      </div>
                    )}
                  </div>

                  {order.deliveryInstructions && (
                    <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900 flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span className="font-mono font-bold uppercase block text-[10px]">
                          Delivery Instructions
                        </span>
                        <span className="break-words">{order.deliveryInstructions}</span>
                      </div>
                      <CopyButton value={order.deliveryInstructions} label="Delivery instructions" />
                    </div>
                  )}
                </div>
              </div>

              {/* Payment & Logistics Summary Card */}
              <div className="bg-card border border-card-border rounded-2xl p-4 sm:p-5 shadow-xs space-y-3.5">
                <div className="flex items-center gap-2 pb-2.5 border-b border-card-border">
                  <IconCreditCard size={17} className="text-brand shrink-0" />
                  <h4 className="text-xs font-bold uppercase tracking-wider font-mono m-0">
                    Payment &amp; Logistics
                  </h4>
                </div>

                <div className="space-y-2 text-xs font-mono">
                  <div className="flex justify-between gap-2">
                    <span className="text-text-muted">Method</span>
                    <span className="font-bold text-text-main uppercase">
                      {order.paymentMethod || "COD"}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2 items-center">
                    <span className="text-text-muted">Payment Status</span>
                    <PaymentStatusBadge status={order.paymentStatus} />
                  </div>
                  {order.deliveryFeePrepaid && (
                    <div className="flex justify-between gap-2">
                      <span className="text-text-muted">Delivery Prepaid Ref</span>
                      <span className="font-bold text-emerald-700 truncate max-w-[160px]">
                        {order.deliveryFeeTxnId || "Paid"}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between gap-2">
                    <span className="text-text-muted">Courier</span>
                    <span className="font-bold text-text-main">{order.courier || "Unassigned"}</span>
                  </div>
                  <div className="flex justify-between gap-2 items-center">
                    <span className="text-text-muted">Tracking #</span>
                    <div className="flex items-center gap-1 min-w-0">
                      <span className="font-bold text-text-main break-all text-right">
                        {order.trackingNumber || "—"}
                      </span>
                      <CopyButton value={order.trackingNumber} label="Tracking number" />
                    </div>
                  </div>
                </div>

                {order.statusHistory && order.statusHistory.length > 0 && (
                  <div className="pt-3 border-t border-card-border space-y-2">
                    <div className="flex items-center gap-1.5 text-[10px] font-mono font-bold uppercase text-text-muted">
                      <IconClock size={12} /> Status Timeline
                    </div>
                    <div className="space-y-1.5">
                      {order.statusHistory.map((ev, i) => (
                        <div
                          key={`${ev.status}_${i}`}
                          className="flex items-center justify-between gap-2 text-[11px] font-mono"
                        >
                          <span className="font-bold text-text-main uppercase">{ev.status}</span>
                          <span className="text-text-muted">{formatSLDate(ev.date)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
