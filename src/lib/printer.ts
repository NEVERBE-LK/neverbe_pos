import { invoke } from "@tauri-apps/api/core";
import { Order } from "@/model/Order";
import { formatSLDate } from "@/utils/date";

export type PrinterConnectionType = "system" | "network";

export interface PrinterInfo {
  name: string;
  isDefault: boolean;
  status?: string | null;
  driver?: string | null;
  port?: string | null;
  isThermal: boolean;
  thermalScore: number;
  detectedPaperWidthMm?: number | null;
  detectedAutoCutter?: boolean | null;
}

export interface AutoDetectedPrinter {
  printer: PrinterInfo | null;
  printers: PrinterInfo[];
  paperWidthMm: number;
  autoCut: boolean;
  detectionSource: string;
}

export interface NetworkProbeResult {
  reachable: boolean;
  modelName?: string | null;
  detectedPaperWidthMm?: number | null;
  detectedAutoCutter?: boolean | null;
}

export interface PrinterSettings {
  connectionType: PrinterConnectionType;
  printerName: string;
  networkHost: string;
  networkPort: number;
  paperWidthMm: number;
  copies: number;
  autoDetect: boolean;
  autoPrintOnCheckout: boolean;
  autoCut: boolean;
  openCashDrawerOnCash: boolean;
  printLogo: boolean;
  detectionSource?: string;
}

export const PRINTER_SETTINGS_KEY = "neverbePOSPrinterSettings";

export const DEFAULT_PRINTER_SETTINGS: PrinterSettings = {
  connectionType: "system",
  printerName: "",
  networkHost: "",
  networkPort: 9100,
  paperWidthMm: 58,
  copies: 1,
  autoDetect: true,
  autoPrintOnCheckout: true,
  autoCut: true,
  openCashDrawerOnCash: true,
  printLogo: true,
  detectionSource: "",
};

function clampPaperWidthMm(val: unknown): number {
  const n = Number(val);
  if (!Number.isFinite(n) || n < 40 || n > 120) return 58;
  return Math.round(n);
}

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
      paperWidthMm: clampPaperWidthMm(parsed.paperWidthMm ?? 58),
      copies: Math.min(5, Math.max(1, Number(parsed.copies) || 1)),
      networkPort: Math.min(65535, Math.max(1, Number(parsed.networkPort) || 9100)),
      autoDetect: parsed.autoDetect !== false,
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
    paperWidthMm: clampPaperWidthMm(settings.paperWidthMm),
    copies: Math.min(5, Math.max(1, Number(settings.copies) || 1)),
    networkPort: Math.min(65535, Math.max(1, Number(settings.networkPort) || 9100)),
    networkHost: (settings.networkHost || "").trim(),
    printerName: settings.printerName || "",
    autoDetect: settings.autoDetect !== false,
    detectionSource: settings.detectionSource || "",
  };
  try {
    window.localStorage.setItem(PRINTER_SETTINGS_KEY, JSON.stringify(normalized));
    window.dispatchEvent(
      new CustomEvent("neverbe-printer-settings-changed", {
        detail: normalized,
      }),
    );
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

export async function autoDetectPrinter(): Promise<AutoDetectedPrinter | null> {
  if (!isTauriApp()) return null;
  return invoke<AutoDetectedPrinter>("auto_detect_printer");
}

export async function probeNetworkPrinter(
  host: string,
  port: number,
): Promise<NetworkProbeResult | null> {
  if (!isTauriApp() || !host.trim()) return null;
  return invoke<NetworkProbeResult>("probe_network_printer", {
    host: host.trim(),
    port,
  });
}

let inFlightSync: Promise<AutoDetectedPrinter | null> | null = null;

/**
 * Silently probes connected thermal printers (OS spooler or LAN :9100),
 * automatically choosing the best thermal printer, paper width, and auto-cutter
 * settings in the background without requiring any user interaction.
 */
export async function syncAutoDetectedPrinterInBackground(): Promise<AutoDetectedPrinter | null> {
  if (!isTauriApp()) return null;
  if (inFlightSync) return inFlightSync;

  inFlightSync = (async () => {
    const current = getPrinterSettings();

    if (current.connectionType === "network") {
      if (current.autoDetect && current.networkHost.trim()) {
        try {
          const probe = await probeNetworkPrinter(
            current.networkHost,
            current.networkPort,
          );
          if (probe?.reachable) {
            const nextWidth = probe.detectedPaperWidthMm ?? current.paperWidthMm;
            const nextCut = probe.detectedAutoCutter ?? current.autoCut;
            const nextSource = probe.modelName
              ? `LAN ${probe.modelName} (${nextWidth}mm${nextCut ? ", Auto-Cut" : ""})`
              : `LAN ${current.networkHost}:${current.networkPort}`;

            if (
              nextWidth !== current.paperWidthMm ||
              nextCut !== current.autoCut ||
              nextSource !== (current.detectionSource || "")
            ) {
              savePrinterSettings({
                ...current,
                paperWidthMm: nextWidth,
                autoCut: nextCut,
                detectionSource: nextSource,
              });
            }
          }
        } catch {
          // Ignore transient network probe failures
        }
      }
      return null;
    }

    try {
      const detected = await autoDetectPrinter();
      if (!detected) return null;

      const detectedName = detected.printer?.name || "";
      const savedStillExists =
        !current.printerName ||
        detected.printers.some((p) => p.name === current.printerName);

      if (current.autoDetect || !savedStillExists) {
        const nextName = detectedName;
        const nextWidth = detected.paperWidthMm;
        const nextCut = detected.autoCut;
        const nextSource = detected.detectionSource;

        if (
          nextName !== current.printerName ||
          nextWidth !== current.paperWidthMm ||
          nextCut !== current.autoCut ||
          nextSource !== (current.detectionSource || "")
        ) {
          savePrinterSettings({
            ...current,
            printerName: nextName,
            paperWidthMm: nextWidth,
            autoCut: nextCut,
            detectionSource: nextSource,
          });
        }
      }

      return detected;
    } catch {
      return null;
    }
  })().finally(() => {
    inFlightSync = null;
  });

  return inFlightSync;
}

export function buildInvoiceReceiptPayload(order: Order) {
  const items = (order.items || []).map((item) => {
    const qty = Number(item.quantity || 0);
    const lineDiscount = Number(item.discount || 0);
    const unitDiscount = qty > 0 ? lineDiscount / qty : lineDiscount;
    return {
      name: item.name || "Item",
      variantName: item.variantName || null,
      size: item.size || null,
      quantity: qty,
      price: Number(item.price || 0),
      discount: unitDiscount,
    };
  });

  const rawSubtotal = items.reduce((acc, i) => acc + i.price * i.quantity, 0);
  const itemDiscountTotal = (order.items || []).reduce(
    (acc, i) => acc + Number(i.discount || 0),
    0,
  );
  const promotionDiscount = Number(order.promotionDiscount || 0);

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
    promotionDiscount,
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

async function resolveSettingsForPrint(
  settingsOverride?: PrinterSettings,
): Promise<PrinterSettings> {
  if (settingsOverride) return settingsOverride;
  let settings = getPrinterSettings();
  if (
    settings.autoDetect &&
    settings.connectionType === "system" &&
    !settings.printerName
  ) {
    await syncAutoDetectedPrinterInBackground();
    settings = getPrinterSettings();
  }
  return settings;
}

export async function printInvoiceDirect(
  order: Order,
  opts?: { openCashDrawer?: boolean; settingsOverride?: PrinterSettings },
): Promise<void> {
  const settings = await resolveSettingsForPrint(opts?.settingsOverride);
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
  const settings = await resolveSettingsForPrint(settingsOverride);
  const config = toNativePrinterConfig(settings);
  const receipt = buildExchangeReceiptPayload(exchange, creditNote);
  await invoke("print_exchange_receipt", { config, receipt });
}

export async function printTestReceipt(
  settingsOverride?: PrinterSettings,
): Promise<void> {
  const settings = await resolveSettingsForPrint(settingsOverride);
  const config = toNativePrinterConfig(settings);
  await invoke("print_test_receipt", { config });
}

export async function openCashDrawerDirect(
  settingsOverride?: PrinterSettings,
): Promise<void> {
  const settings = await resolveSettingsForPrint(settingsOverride);
  const config = toNativePrinterConfig(settings, { openCashDrawer: true });
  await invoke("open_cash_drawer", { config });
}
