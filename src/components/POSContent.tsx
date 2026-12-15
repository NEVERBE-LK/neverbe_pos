"use client";

import { Spin } from "antd";
import POSHero from "./POSHero";
import POSProducts from "./POSProducts";
import POSInvoiceDetails from "./POSInvoiceDetails";
import POSPaymentForm from "./POSPaymentForm";
import POSStockDialog from "./POSStockDialog";
import { usePOS } from "../context/POSContext";
import { isTauriApp } from "@/lib/printer";

export default function POSContent() {
  const { isProductsLoading, stocks, selectedStockId, items, openPaymentDialog, promoEvaluation } = usePOS();
  const currentStock = stocks?.find((s) => s.id === selectedStockId);
  const storeName = currentStock?.label || currentStock?.name || "neverbe. Store";
  const grandTotal = Math.max(
    0,
    items.reduce((acc, item) => acc + item.price * item.quantity - (item.discount || 0), 0) -
      promoEvaluation.totalPromotionDiscount,
  );
  const desktop = isTauriApp();

  return (
    <div className="flex flex-col min-h-[calc(100dvh-var(--pos-titlebar-h,0px))] lg:h-[calc(100dvh-var(--pos-titlebar-h,0px))] w-full bg-canvas overflow-auto lg:overflow-hidden select-none font-sans text-text-main">
      {/* Main Grid Layout */}
      <div className="flex-1 flex flex-col lg:flex-row gap-3 sm:gap-3.5 p-2 sm:p-4 lg:p-5 lg:min-h-0 lg:overflow-hidden relative">
        {/* Left Panel - Hero, Search & Catalog Grid */}
        <div className="flex-1 min-w-0 flex flex-col gap-2.5 h-auto lg:h-full transition-all duration-200">
          <POSHero />
          {isProductsLoading ? (
            <div className="flex justify-center items-center flex-1 min-h-[300px] sm:min-h-[360px] bg-card rounded-2xl border border-card-border">
              <Spin size="large" />
            </div>
          ) : (
            <div className="flex-1 flex flex-col max-h-[60vh] lg:max-h-none lg:min-h-0 overflow-hidden">
              <POSProducts />
            </div>
          )}
        </div>

        {/* Right Panel - Order & Invoice Details */}
        <div className="w-full lg:w-[400px] xl:w-[440px] 2xl:w-[480px] shrink-0 flex flex-col h-auto lg:h-full transition-all duration-200">
          <POSInvoiceDetails />
        </div>

        {/* Dialogs */}
        <POSStockDialog />
        <POSPaymentForm />
      </div>

      {/* Mobile Sticky Checkout Bar (< lg) */}
      {items.length > 0 && (
        <div className="lg:hidden sticky bottom-0 z-30 bg-brand text-[#f7f6f2] px-3.5 py-2.5 border-t border-white/15 flex items-center justify-between gap-2 shadow-2xl">
          <button
            type="button"
            onClick={() =>
              document.getElementById("pos-cart-section")?.scrollIntoView({ behavior: "smooth" })
            }
            className="text-left min-w-0 bg-transparent border-none text-[#f7f6f2] cursor-pointer p-0"
          >
            <span className="block text-[10px] font-bold uppercase tracking-wider text-white/75 font-mono">
              {items.length} {items.length === 1 ? "Item" : "Items"} in Cart
            </span>
            <span className="block text-sm font-black font-mono truncate">
              Rs. {grandTotal.toLocaleString()}
            </span>
          </button>
          <button
            type="button"
            onClick={openPaymentDialog}
            className="px-4 py-2 rounded-[10px] bg-brand hover:bg-brand-hover text-white font-bold text-xs uppercase tracking-wider border-none cursor-pointer shrink-0 font-mono transition-colors"
          >
            Checkout
          </button>
        </div>
      )}

      {/* Counter Sub-Footer */}
      <footer className="bg-surface border-t border-card-border py-2.5 px-5 flex flex-col sm:flex-row justify-between items-center gap-2 text-[10px] font-bold text-text-muted tracking-widest uppercase z-10 shrink-0 font-mono">
        <span className="flex items-center gap-2">
          <span>&copy; {new Date().getFullYear()} neverbe. POS</span>
          <span className="text-border-strong">&middot;</span>
          <span className="text-brand font-bold">{storeName}</span>
        </span>
        <span className="text-text-sub font-semibold">
          {desktop
            ? "F2 Search · F4 Pay · F6 Exchange · F8 Invoices · F9 Drawer · F11 Fullscreen"
            : "Colombo Retail Counter Terminal"}
        </span>
      </footer>
    </div>
  );
}
