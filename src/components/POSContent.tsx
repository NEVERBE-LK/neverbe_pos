"use client";

import { Spin } from "antd";
import POSHero from "./POSHero";
import POSProducts from "./POSProducts";
import POSInvoiceDetails from "./POSInvoiceDetails";
import POSPaymentForm from "./POSPaymentForm";
import POSStockDialog from "./POSStockDialog";
import { usePOS } from "../context/POSContext";

export default function POSContent() {
  const { isProductsLoading, stocks, selectedStockId, items, openPaymentDialog } = usePOS();
  const currentStock = stocks?.find((s) => s.id === selectedStockId);
  const storeName = currentStock?.label || currentStock?.name || "neverbe. Store";
  const grandTotal = items.reduce((acc, item) => acc + item.price * item.quantity - (item.discount || 0), 0);

  return (
    <div className="flex flex-col min-h-screen lg:h-screen w-full bg-[#f4f3ef] overflow-auto lg:overflow-hidden select-none font-sans">
      {/* Main Grid Layout */}
      <div className="flex-1 flex flex-col lg:flex-row gap-3 sm:gap-3.5 p-2 sm:p-4 lg:p-5 lg:min-h-0 lg:overflow-hidden relative">
        {/* Left Panel - Hero, Search & Catalog Grid */}
        <div className="flex-1 min-w-0 flex flex-col gap-2.5 h-auto lg:h-full transition-all duration-200">
          <POSHero />
          {isProductsLoading ? (
            <div className="flex justify-center items-center flex-1 min-h-[300px] sm:min-h-[360px] bg-white rounded-2xl border border-neutral-200/80">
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
        <div className="lg:hidden sticky bottom-0 z-30 bg-neutral-950 text-white px-3 py-2.5 border-t border-neutral-800 flex items-center justify-between gap-2 shadow-2xl">
          <button
            type="button"
            onClick={() =>
              document.getElementById("pos-cart-section")?.scrollIntoView({ behavior: "smooth" })
            }
            className="text-left min-w-0 bg-transparent border-none text-white cursor-pointer p-0"
          >
            <span className="block text-[10px] font-bold uppercase tracking-wider text-neutral-400 font-mono">
              {items.length} {items.length === 1 ? "Item" : "Items"} in Cart
            </span>
            <span className="block text-sm font-black font-mono truncate">
              Rs. {grandTotal.toLocaleString()}
            </span>
          </button>
          <button
            type="button"
            onClick={openPaymentDialog}
            className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs uppercase tracking-wider border-none cursor-pointer shrink-0 font-mono"
          >
            Checkout
          </button>
        </div>
      )}

      {/* Counter Sub-Footer */}
      <footer className="bg-[#f7f6f2] border-t border-[#e3dfd5] py-2.5 px-5 flex flex-col sm:flex-row justify-between items-center gap-2 text-[10px] font-bold text-[#757268] tracking-widest uppercase z-10 shrink-0 font-mono">
        <span className="flex items-center gap-2">
          <span>&copy; {new Date().getFullYear()} neverbe. POS</span>
          <span className="text-[#d4d0c5]">&middot;</span>
          <span className="text-[#183d2b] font-bold">{storeName}</span>
        </span>
        <span className="text-[#525049] font-semibold">
          Colombo Retail Counter Terminal
        </span>
      </footer>
    </div>
  );
}
