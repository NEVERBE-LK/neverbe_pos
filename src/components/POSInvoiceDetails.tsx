import React, { useMemo, useState } from "react";
import { Button, Spin } from "antd";
import { IconTrash, IconReceipt, IconLoader2, IconShoppingCartOff } from "@tabler/icons-react";
import { usePOS } from "../context/POSContext";
import toast from "react-hot-toast";

export default function POSInvoiceDetails() {
  const {
    items,
    invoiceId,
    isInvoiceLoading,
    removeItemFromCart,
    openPaymentDialog,
    todayOrdersCount,
  } = usePOS();

  // Track in-flight removal requests to prevent double-clicks
  const [removingIds, setRemovingIds] = useState<Set<string>>(new Set());

  // Calculate totals
  const { subtotal, totalDiscount, grandTotal } = useMemo(() => {
    const subtotal = items.reduce(
      (acc, item) => acc + item.price * item.quantity,
      0
    );
    const totalDiscount = items.reduce((acc, item) => acc + item.discount, 0);
    const grandTotal = subtotal - totalDiscount;
    return { subtotal, totalDiscount, grandTotal };
  }, [items]);

  const handleRemoveItem = async (item: any, index: number) => {
    const itemKey = `${item.itemId}-${item.variantId}-${item.size}-${index}`;

    if (removingIds.has(itemKey)) return;

    setRemovingIds((prev) => new Set(prev).add(itemKey));
    try {
      await removeItemFromCart(item);
      toast.success("Item removed");
    } catch (error: any) {
      toast.error(error.message || "Failed to remove item");
    } finally {
      setRemovingIds((prev) => {
        const next = new Set(prev);
        next.delete(itemKey);
        return next;
      });
    }
  };

  const handleCheckout = () => {
    if (items.length === 0) {
      toast.error("Cart is empty");
      return;
    }
    openPaymentDialog();
  };

  return (
    <div id="pos-cart-section" className="flex-1 flex flex-col rounded-2xl shadow-xs border border-card-border overflow-hidden bg-card mt-1 lg:mt-0">
      {/* Studio Terminal Header */}
      <div className="px-3.5 py-3 sm:px-5 sm:py-4 bg-ink text-[#f7f6f2] flex justify-between items-center rounded-t-2xl border-b border-[#252925] shrink-0 gap-2">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-[10px] bg-ink-surface border border-[#2c312c] flex items-center justify-center text-[#f7f6f2] shrink-0">
            <IconReceipt size={18} />
          </div>
          <div className="min-w-0">
            <h2 className="text-xs lg:text-sm font-bold uppercase tracking-[0.16em] text-[#f7f6f2] leading-tight truncate m-0 font-mono">
              Current Order
            </h2>
            {todayOrdersCount !== undefined && (
              <span className="text-[10px] font-bold text-[#b5b2a8] font-mono tracking-wider block mt-0.5">
                #{todayOrdersCount} TODAY
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="bg-ink-surface text-[#f7f6f2] px-3 py-1.5 rounded-[10px] font-bold font-mono text-xs border border-[#2c312c] tracking-wider">
            #{invoiceId || "------"}
          </span>
        </div>
      </div>

      {/* Items List */}
      <div className="flex-1 overflow-y-auto p-3 sm:p-4 bg-surface">
        {isInvoiceLoading ? (
          <div className="flex justify-center items-center h-full min-h-[220px]">
            <Spin size="large" />
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-col justify-center items-center h-full py-16 text-center select-none">
            <div className="w-14 h-14 rounded-2xl bg-panel flex items-center justify-center text-text-muted mb-3">
              <IconShoppingCartOff size={28} stroke={1.5} />
            </div>
            <p className="font-bold text-sm uppercase text-text-main tracking-widest m-0 font-mono">
              Cart is Empty
            </p>
            <p className="text-xs font-medium text-text-muted mt-1 max-w-[220px]">
              Tap or click products to add items to this order
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-2.5">
            {items.map((item, index) => {
              const itemKey = `${item.itemId}-${item.variantId}-${item.size}-${index}`;
              const isRemoving = removingIds.has(itemKey);

              return (
                <div
                  key={itemKey}
                  className="p-3.5 bg-card rounded-2xl border border-card-border transition-colors hover:border-brand hover:shadow-xs group flex flex-col gap-2"
                >
                  <div className="flex gap-3 items-center">
                    {/* Thumbnail */}
                    <div className="w-12 h-12 lg:w-14 lg:h-14 shrink-0 bg-surface rounded-xl p-1 border border-card-border flex items-center justify-center overflow-hidden">
                      <img
                        src={item.thumbnail || "/placeholder.png"}
                        alt={item.name}
                        className="w-full h-full object-contain"
                      />
                    </div>

                    {/* Title & Variant */}
                    <div className="flex-1 min-w-0">
                      <p className="font-bold text-xs lg:text-sm text-text-main truncate leading-snug m-0 font-display">
                        {item.name}
                      </p>
                      <p className="text-[10px] text-text-muted font-bold uppercase mt-0.5 tracking-wider truncate m-0 font-mono">
                        {item.variantName} · SIZE {item.size}
                      </p>
                    </div>

                    {/* Delete action */}
                    <button
                      type="button"
                      onClick={() => handleRemoveItem(item, index)}
                      disabled={isRemoving}
                      className={`p-1.5 rounded-lg shrink-0 transition-colors cursor-pointer bg-transparent border-none ${
                        isRemoving
                          ? "text-border-strong cursor-not-allowed"
                          : "text-text-muted hover:text-red-600 hover:bg-red-50"
                      }`}
                      title="Remove item"
                      aria-label="Remove item"
                    >
                      {isRemoving ? (
                        <IconLoader2 size={16} className="animate-spin" />
                      ) : (
                        <IconTrash size={16} />
                      )}
                    </button>
                  </div>

                  {/* Pricing row with ample space */}
                  <div className="flex flex-wrap items-center justify-between gap-1.5 pt-2 border-t border-dashed border-card-border mt-0.5">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-bold text-text-sub bg-canvas px-2 py-0.5 rounded-md font-mono border border-card-border">
                        Rs. {item.price.toLocaleString()} × {item.quantity}
                      </span>
                      {item.discount > 0 && (
                        <span className="text-[9px] font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded font-mono">
                          -Rs. {item.discount.toLocaleString()}
                        </span>
                      )}
                    </div>
                    <span className="text-sm lg:text-base font-extrabold text-text-main font-mono">
                      Rs. {(item.price * item.quantity - (item.discount || 0)).toLocaleString()}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Summary Section */}
      <div className="p-4 lg:p-5 bg-card border-t border-card-border shadow-[0_-10px_25px_-10px_rgba(17,18,16,0.04)] relative z-10 rounded-b-2xl shrink-0">
        <div className="flex justify-between mb-2 text-xs">
          <span className="text-text-sub font-bold uppercase tracking-wider font-mono text-[11px]">
            Subtotal ({items.length} {items.length === 1 ? "item" : "items"})
          </span>
          <span className="font-bold text-text-main font-mono">
            Rs. {subtotal.toLocaleString()}
          </span>
        </div>

        {totalDiscount > 0 && (
          <div className="flex justify-between mb-2 text-xs">
            <span className="text-text-sub font-bold uppercase tracking-wider font-mono text-[11px]">
              Total Discount
            </span>
            <span className="font-bold text-brand bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200 font-mono text-xs">
              -Rs. {totalDiscount.toLocaleString()}
            </span>
          </div>
        )}

        <div className="border-t border-dashed border-card-border my-3" />

        <div className="flex justify-between items-baseline mb-4">
          <span className="text-xs lg:text-sm font-bold uppercase text-text-main tracking-widest font-mono">
            Grand Total
          </span>
          <span className="text-2xl lg:text-3xl font-extrabold text-text-main leading-none font-mono">
            Rs. {grandTotal.toLocaleString()}
          </span>
        </div>

        {/* Studio Checkout Button */}
        <Button
          size="large"
          block
          disabled={items.length === 0}
          onClick={handleCheckout}
          className={`h-12 text-xs lg:text-sm font-bold uppercase tracking-[0.14em] rounded-[10px] transition-colors duration-200 font-mono ${
            items.length > 0
              ? "!bg-brand hover:!bg-brand-hover !text-white !border-none shadow-sm cursor-pointer"
              : "!bg-panel !text-text-muted !border-none cursor-not-allowed"
          }`}
        >
          Proceed to Payment
        </Button>
      </div>
    </div>
  );
}
