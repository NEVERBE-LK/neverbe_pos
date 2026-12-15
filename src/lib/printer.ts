import { invoke } from "@tauri-apps/api/core";
import { Order } from "@/model/Order";
import { formatSLDate } from "@/utils/date";

export type PrinterConnectionType = "system" | "network";

export interface PrinterInfo {
  name: string;
  isDefault: boolean;
  status?: string | null;
}

export interface PrinterSettings {
  connectionType: PrinterConnectionType;
  printerName: string;
  networkHost: string;
  networkPort: number;
  paperWidthMm: 58 | 80;
  copies: number;
  autoPrintOnCheckout: boolean;
  autoCut: boolean;
  openCashDrawerOnCash: boolean;
  printLogo: boolean;
}

export const PRINTER_SETTINGS_KEY = "neverbePOSPrinterSettings";

export const DEFAULT_PRINTER_SETTINGS: PrinterSettings = {
  connectionType: "system",
  printerName: "",
  networkHost: "",
  networkPort: 9100,
  paperWidthMm: 58,
  copies: 1,
  autoPrintOnCheckout: true,
  autoCut: true,
  openCashDrawerOnCash: false,
  printLogo: true,
};

export function isTauriApp(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function getPrinterSettings(): PrinterSettings {
  try {
    const raw = window.localStorage.getItem(PRINTER_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_PRINTER_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<PrinterSettings>;
    return {
      ...DEFAULT_PRINTER_SETTINGS,
      ...parsed,
      connectionType: parsed.connectionType === "network" ? "network" : "system",
      paperWidthMm: parsed.paperWidthMm === 80 ? 80 : 58,
      copies: Math.min(5, Math.max(1, Number(parsed.copies) || 1)),
      networkPort: Math.min(65535, Math.max(1, Number(parsed.networkPort) || 9100)),
    };
  } catch {
    return { ...DEFAULT_PRINTER_SETTINGS };
  }
}

export function savePrinterSettings(settings: PrinterSettings): PrinterSettings {
  const normalized: PrinterSettings = {
    ...DEFAULT_PRINTER_SETTINGS,
    ...settings,
    connectionType: settings.connectionType === "network" ? "network" : "system",
    paperWidthMm: settings.paperWidthMm === 80 ? 80 : 58,
    copies: Math.min(5, Math.max(1, Number(settings.copies) || 1)),
    networkPort: Math.min(65535, Math.max(1, Number(settings.networkPort) || 9100)),
    networkHost: (settings.networkHost || "").trim(),
    printerName: settings.printerName || "",
  };
  try {
    window.localStorage.setItem(PRINTER_SETTINGS_KEY, JSON.stringify(normalized));
  } catch {
    // Ignore localStorage quota errors
  }
  return normalized;
}

interface NativePrinterTarget {
  kind: "system" | "network";
  name?: string | null;
  host?: string;
  port?: number;
}

interface NativePrinterConfig {
  target: NativePrinterTarget;
  paperWidthMm: number;
  copies: number;
  autoCut: boolean;
  openCashDrawer: boolean;
  printLogo: boolean;
}

export function toNativePrinterConfig(
  settings: PrinterSettings,
  overrides?: { openCashDrawer?: boolean },
): NativePrinterConfig {
  const target: NativePrinterTarget =
    settings.connectionType === "network"
      ? {
          kind: "network",
          host: settings.networkHost.trim(),
          port: settings.networkPort || 9100,
        }
      : {
          kind: "system",
          name: settings.printerName ? settings.printerName : null,
        };

  return {
    target,
    paperWidthMm: settings.paperWidthMm,
    copies: settings.copies,
    autoCut: settings.autoCut,
    openCashDrawer: overrides?.openCashDrawer ?? false,
    printLogo: settings.printLogo,
  };
}

export async function listSystemPrinters(): Promise<PrinterInfo[]> {
  if (!isTauriApp()) return [];
  return invoke<PrinterInfo[]>("list_printers");
}

export function buildInvoiceReceiptPayload(order: Order) {
  const items = (order.items || []).map((item) => ({
    name: item.name || "Item",
    size: item.size || null,
    quantity: Number(item.quantity || 0),
    price: Number(item.price || 0),
    discount: Number(item.discount || 0),
  }));

  const rawSubtotal = items.reduce((acc, i) => acc + i.price * i.quantity, 0);
  const itemDiscountTotal = items.reduce(
    (acc, i) => acc + (i.discount || 0) * i.quantity,
    0,
  );

  const methodLower = (order.paymentMethod || "").toLowerCase();
  const isCOD =
    methodLower.includes("cod") || methodLower.includes("cash on delivery");
  const isFeePrepaid = isCOD && !!order.deliveryFeePrepaid;
  const prepaidShipping = isFeePrepaid ? Number(order.shippingFee || 450) : 0;
  const total = Number(order.total || 0);
  const codBalance = Math.max(0, total - prepaidShipping);

  return {
    orderId: order.orderId || "",
    createdAtFormatted: formatSLDate(order.createdAt),
    items,
    subtotal: rawSubtotal,
    itemDiscountTotal,
    fee: Number(order.fee || 0),
    isFeePrepaid,
    prepaidShipping,
    total,
    codBalance,
    paymentMethod: order.paymentMethod || "UNKNOWN",
  };
}

export interface ExchangeItemInput {
  name?: string;
  size?: string | null;
  quantity?: number;
  price?: number;
  discount?: number;
  condition?: string | null;
}

export interface ExchangeReceiptInput {
  id?: string;
  originalOrderId?: string;
  createdAt?: string | number | Date;
  returnedItems?: ExchangeItemInput[];
  replacementItems?: ExchangeItemInput[];
  returnTotal?: number;
  replacementTotal?: number;
  priceDifference?: number;
  refundMethod?: string;
}

export interface CreditNoteInput {
  id?: string;
  refundMethod?: string;
}

export function buildExchangeReceiptPayload(
  exchange: ExchangeReceiptInput,
  creditNote?: CreditNoteInput | null,
) {
  const diff = Number(exchange?.priceDifference || 0);
  return {
    exchangeId: String(exchange?.id || ""),
    originalOrderId: String(exchange?.originalOrderId || ""),
    creditNoteId: creditNote?.id ? String(creditNote.id) : null,
    createdAtFormatted: formatSLDate(
      exchange?.createdAt || new Date().toISOString(),
    ),
    returnedItems: (exchange?.returnedItems || []).map((it) => ({
      name: String(it.name || "Item"),
      size: it.size ? String(it.size) : null,
      quantity: Number(it.quantity || 0),
      price: Number(it.price || 0),
      discount: Number(it.discount || 0),
      condition: it.condition ? String(it.condition) : "RESTOCKABLE",
    })),
    replacementItems: (exchange?.replacementItems || []).map((it) => ({
      name: String(it.name || "Item"),
      size: it.size ? String(it.size) : null,
      quantity: Number(it.quantity || 0),
      price: Number(it.price || 0),
      discount: Number(it.discount || 0),
      condition: null,
    })),
    returnTotal: Number(exchange?.returnTotal || 0),
    replacementTotal: Number(exchange?.replacementTotal || 0),
    priceDifference: diff,
    refundMethod:
      diff < 0
        ? String(
            creditNote?.refundMethod || exchange?.refundMethod || "STORE_CREDIT",
          )
        : null,
  };
}

export async function printInvoiceDirect(
  order: Order,
  opts?: { openCashDrawer?: boolean; settingsOverride?: PrinterSettings },
): Promise<void> {
  const settings = opts?.settingsOverride ?? getPrinterSettings();
  const config = toNativePrinterConfig(settings, {
    openCashDrawer: opts?.openCashDrawer ?? false,
  });
  const receipt = buildInvoiceReceiptPayload(order);
  await invoke("print_invoice_receipt", { config, receipt });
}

export async function printExchangeDirect(
  exchange: ExchangeReceiptInput,
  creditNote?: CreditNoteInput | null,
  settingsOverride?: PrinterSettings,
): Promise<void> {
  const settings = settingsOverride ?? getPrinterSettings();
  const config = toNativePrinterConfig(settings);
  const receipt = buildExchangeReceiptPayload(exchange, creditNote);
  await invoke("print_exchange_receipt", { config, receipt });
}

export async function printTestReceipt(
  settingsOverride?: PrinterSettings,
): Promise<void> {
  const settings = settingsOverride ?? getPrinterSettings();
  const config = toNativePrinterConfig(settings);
  await invoke("print_test_receipt", { config });
}

export async function openCashDrawerDirect(
  settingsOverride?: PrinterSettings,
): Promise<void> {
  const settings = settingsOverride ?? getPrinterSettings();
  const config = toNativePrinterConfig(settings, { openCashDrawer: true });
  await invoke("open_cash_drawer", { config });
}
