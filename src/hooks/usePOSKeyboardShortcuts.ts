import { useEffect } from "react";

interface POSKeyboardShortcutsOptions {
  enabled: boolean;
  onFocusSearch: () => void;
  onOpenPayment: () => void;
  onOpenExchange: () => void;
  onOpenInvoices: () => void;
  onOpenCashDrawer?: () => void;
}

function hasOpenModal(): boolean {
  const wraps = document.querySelectorAll(".ant-modal-wrap, .ant-drawer-open");
  for (const el of wraps) {
    const style = window.getComputedStyle(el);
    if (style.display !== "none" && style.visibility !== "hidden") {
      return true;
    }
  }
  return false;
}

export function usePOSKeyboardShortcuts({
  enabled,
  onFocusSearch,
  onOpenPayment,
  onOpenExchange,
  onOpenInvoices,
  onOpenCashDrawer,
}: POSKeyboardShortcutsOptions) {
  useEffect(() => {
    if (!enabled) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const key = e.key;
      const mod = e.ctrlKey || e.metaKey;

      if (key === "F2" || (mod && key.toLowerCase() === "k")) {
        e.preventDefault();
        if (!hasOpenModal()) {
          onFocusSearch();
        }
        return;
      }

      if (key === "F4") {
        e.preventDefault();
        if (!hasOpenModal()) {
          onOpenPayment();
        }
        return;
      }

      if (key === "F6") {
        e.preventDefault();
        if (!hasOpenModal()) {
          onOpenExchange();
        }
        return;
      }

      if (key === "F8") {
        e.preventDefault();
        if (!hasOpenModal()) {
          onOpenInvoices();
        }
        return;
      }

      if (key === "F9" && onOpenCashDrawer) {
        e.preventDefault();
        onOpenCashDrawer();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    enabled,
    onFocusSearch,
    onOpenPayment,
    onOpenExchange,
    onOpenInvoices,
    onOpenCashDrawer,
  ]);
}
