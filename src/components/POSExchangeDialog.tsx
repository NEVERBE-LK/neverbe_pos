import React, { useState, useEffect, useCallback } from "react";
import { Modal, Input, Button, Table, Alert, Spin, Tag, Segmented, Checkbox } from "antd";
import { POS_FULLSCREEN_MODAL_PROPS } from "./fullscreenModalProps";
import {
  IconX,
  IconSearch,
  IconArrowsExchange,
  IconPlus,
  IconMinus,
  IconCheck,
  IconAlertCircle,
  IconPrinter,
} from "@tabler/icons-react";
import api from "@/lib/api";
import { usePOS } from "../context/POSContext";
import POSVariantDialog from "./POSVariantDialog";
import POSExchangeReceiptPDF from "./POSExchangeReceiptPDF";
import { pdf } from "@react-pdf/renderer";
import toast from "react-hot-toast";
import { isTauriApp, printExchangeDirect } from "@/lib/printer";
import {
  countSLWorkingDaysBetween,
  formatSLDate,
  getCurrentSLDateString,
  getSLWorkingDaysAgoDateString,
  parseSLDate,
} from "../utils/date";

/* ================= TYPES ================= */

interface ExchangeItem {
  itemId: string;
  variantId: string;
  name: string;
  variantName: string;
  size: string;
  quantity: number;
  price: number;
  discount: number;
  maxQuantity?: number;
  condition?: "RESTOCKABLE" | "DAMAGED";
}

interface OrderData {
  orderId: string;
  docId: string;
  items: any[];
  createdAt: string;
  total: number;
  customer?: { name?: string };
}

interface POSExchangeDialogProps {
  open: boolean;
  onClose: () => void;
}

/* ================= COMPONENT ================= */

export default function POSExchangeDialog({
  open,
  onClose,
}: POSExchangeDialogProps) {
  const { selectedStockId } = usePOS();

  const [orderId, setOrderId] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [orderData, setOrderData] = useState<OrderData | null>(null);
  const [eligible, setEligible] = useState(false);
  const [workingDays, setWorkingDays] = useState<number | null>(null);

  const [returnedItems, setReturnedItems] = useState<ExchangeItem[]>([]);
  const [replacementItems, setReplacementItems] = useState<ExchangeItem[]>([]);
  const [processing, setProcessing] = useState(false);
  const [success, setSuccess] = useState(false);
  const [paymentMethods, setPaymentMethods] = useState<any[]>([]);
  const [paymentMethod, setPaymentMethod] = useState("");
  const [refundMethod, setRefundMethod] = useState<"STORE_CREDIT" | "CASH" | "BANK_TRANSFER">("STORE_CREDIT");
  const [sendNotification, setSendNotification] = useState(true);
  const [completedExchange, setCompletedExchange] = useState<any>(null);
  const [completedCreditNote, setCompletedCreditNote] = useState<any>(null);
  const [notes, setNotes] = useState("");

  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [searching, setSearching] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<any>(null);
  const [showVariantDialog, setShowVariantDialog] = useState(false);
  const [eligibleOrders, setEligibleOrders] = useState<any[]>([]);
  const [loadingEligible, setLoadingEligible] = useState(false);

  const returnTotal = returnedItems.reduce(
    (sum, i) => sum + (i.price * i.quantity - (i.discount || 0)),
    0,
  );

  const replacementTotal = replacementItems.reduce(
    (sum, i) => sum + i.price * i.quantity - (i.discount || 0),
    0,
  );

  const priceDifference = replacementTotal - returnTotal;
  const isRefundRequired = priceDifference < 0;

  useEffect(() => {
    const cacheKey = "neverbePOSPaymentMethodsCache";
    if (navigator.onLine) {
      api
        .get("/api/v1/pos/payment-methods")
        .then(({ data }) => {
          if (Array.isArray(data)) {
            setPaymentMethods(data.filter((m: any) => m.status));
            localStorage.setItem(cacheKey, JSON.stringify(data));
          }
        })
        .catch((err) => {
          console.error("Failed to load payment methods", err);
          const cached = localStorage.getItem(cacheKey);
          if (cached) {
            const parsed = JSON.parse(cached);
            setPaymentMethods(parsed.filter((m: any) => m.status));
          }
        });
    } else {
      const cached = localStorage.getItem(cacheKey);
      if (cached) {
        const parsed = JSON.parse(cached);
        setPaymentMethods(parsed.filter((m: any) => m.status));
      }
    }
  }, []);

  const loadEligibleOrders = useCallback(async () => {
    setLoadingEligible(true);
    const todaySL = getCurrentSLDateString();
    const startDate = getSLWorkingDaysAgoDateString(14);

    const filterSuitable = (list: any[]) =>
      list
        .filter((o: any) => {
          if (!o?.orderId || !Array.isArray(o.items) || o.items.length === 0) return false;
          if ((o.status || "").toLowerCase() !== "completed") return false;
          if (selectedStockId && o.stockId && o.stockId !== selectedStockId) return false;
          return countSLWorkingDaysBetween(o.createdAt) <= 14;
        })
        .sort(
          (a: any, b: any) =>
            parseSLDate(b?.createdAt).getTime() - parseSLDate(a?.createdAt).getTime(),
        )
        .slice(0, 10);

    try {
      if (navigator.onLine) {
        const { data } = await api.get("/api/v1/pos/orders", {
          params: {
            ...(selectedStockId ? { stockId: selectedStockId } : {}),
            startDate,
            endDate: todaySL,
            status: "Completed",
            from: "Store",
            limit: 10,
          },
        });
        const list = data?.data || data?.dataList || data;
        setEligibleOrders(Array.isArray(list) ? filterSuitable(list) : []);
      } else {
        const queueStr = localStorage.getItem("neverbePOSOfflineQueue");
        const queue = queueStr ? JSON.parse(queueStr) : [];
        setEligibleOrders(Array.isArray(queue) ? filterSuitable(queue) : []);
      }
    } catch {
      setEligibleOrders([]);
    } finally {
      setLoadingEligible(false);
    }
  }, [selectedStockId]);

  useEffect(() => {
    if (open && !orderData && !success) {
      void loadEligibleOrders();
    }
  }, [open, orderData, success, loadEligibleOrders]);

  const handleSearchOrder = async (overrideOrderId?: string) => {
    const targetId = (typeof overrideOrderId === "string" ? overrideOrderId : orderId).trim();
    if (!targetId) return;
    if (typeof overrideOrderId === "string") {
      setOrderId(targetId);
    }

    setLoading(true);
    setError(null);
    setOrderData(null);
    setEligible(false);
    setReturnedItems([]);
    setReplacementItems([]);
    setSearchQuery("");
    setSearchResults([]);

    try {
      const params: any = { orderId: targetId };
      if (selectedStockId) params.stockId = selectedStockId;

      const { data } = await api.get("/api/v1/pos/exchange", { params });

      if (data.eligible && data.order) {
        setEligible(true);
        setOrderData(data.order);
        setWorkingDays(data.workingDaysElapsed);
      } else {
        setError(data.reason || data.message || "Order not eligible");
        setWorkingDays(data.workingDaysElapsed ?? null);
      }
    } catch (err: any) {
      setError(err?.response?.data?.message || err.message || "Failed to lookup order");
    } finally {
      setLoading(false);
    }
  };

  const handleProductSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim() || !selectedStockId) return;

    setSearching(true);
    const cacheKey = `neverbePOSCachedProducts_${selectedStockId}`;
    try {
      if (navigator.onLine) {
        const { data } = await api.get("/api/v1/pos/products", {
          params: { stockId: selectedStockId, search: searchQuery },
        });
        setSearchResults(Array.isArray(data) ? data : []);
      } else {
        const cached = localStorage.getItem(cacheKey);
        if (cached) {
          const allProducts: any[] = JSON.parse(cached);
          const q = searchQuery.toLowerCase();
          const filtered = allProducts.filter(p => {
            const nameMatch = p.name?.toLowerCase().includes(q);
            const skuMatch = p.sku?.toLowerCase().includes(q);
            const brandMatch = p.brand?.toLowerCase().includes(q);
            const categoryMatch = p.category?.toLowerCase().includes(q);
            const variantMatch = p.variants?.some((v: any) =>
              v.name?.toLowerCase().includes(q) ||
              v.variantName?.toLowerCase().includes(q) ||
              v.color?.toLowerCase().includes(q) ||
              v.id?.toLowerCase().includes(q) ||
              v.variantId?.toLowerCase().includes(q)
            );
            return nameMatch || skuMatch || brandMatch || categoryMatch || variantMatch;
          });
          setSearchResults(filtered);
        }
      }
    } catch {
      const cached = localStorage.getItem(cacheKey);
      if (cached) {
        const allProducts: any[] = JSON.parse(cached);
        const q = searchQuery.toLowerCase();
        const filtered = allProducts.filter(p => {
          const nameMatch = p.name?.toLowerCase().includes(q);
          const skuMatch = p.sku?.toLowerCase().includes(q);
          const brandMatch = p.brand?.toLowerCase().includes(q);
          const categoryMatch = p.category?.toLowerCase().includes(q);
          const variantMatch = p.variants?.some((v: any) =>
            v.name?.toLowerCase().includes(q) ||
            v.variantName?.toLowerCase().includes(q) ||
            v.color?.toLowerCase().includes(q) ||
            v.id?.toLowerCase().includes(q) ||
            v.variantId?.toLowerCase().includes(q)
          );
          return nameMatch || skuMatch || brandMatch || categoryMatch || variantMatch;
        });
        setSearchResults(filtered);
      } else {
        toast.error("Product search failed");
      }
    } finally {
      setSearching(false);
    }
  };

  const handleSelectProduct = (product: any) => {
    setSelectedProduct(product);
    setShowVariantDialog(true);
  };

  const handleAddReplacement = (item: any) => {
    const index = replacementItems.findIndex(
      (r) =>
        r.itemId === item.itemId &&
        r.variantId === item.variantId &&
        r.size === item.size,
    );

    if (index >= 0) {
      const updated = [...replacementItems];
      updated[index].quantity += item.quantity;
      updated[index].discount =
        (updated[index].discount || 0) + (item.discount || 0);
      setReplacementItems(updated);
    } else {
      setReplacementItems([...replacementItems, item]);
    }

    setSearchQuery("");
    setSearchResults([]);
  };

  const addToReturn = (item: any) => {
    const existing = returnedItems.find(
      (r) =>
        r.itemId === item.itemId &&
        r.variantId === item.variantId &&
        r.size === item.size,
    );

    if (existing) {
      const limit = item.maxQuantity ?? item.quantity;
      if (existing.quantity < limit) {
        existing.quantity += 1;
        if (item.discount) {
          existing.discount =
            (item.discount / item.quantity) * existing.quantity;
        }
        setReturnedItems([...returnedItems]);
      }
    } else {
      const limit = item.maxQuantity ?? item.quantity;
      if (limit <= 0) return;
      setReturnedItems([
        ...returnedItems,
        {
          itemId: item.itemId,
          variantId: item.variantId,
          name: item.name,
          variantName: item.variantName || "",
          size: item.size,
          quantity: 1,
          price: item.price,
          discount: item.discount ? item.discount / item.quantity : 0,
          maxQuantity: limit,
          condition: "RESTOCKABLE",
        },
      ]);
    }
  };

  const removeFromReturn = (item: ExchangeItem) => {
    if (item.quantity > 1) {
      item.quantity -= 1;
      if (item.discount) {
        const oldQty = item.quantity + 1;
        item.discount = (item.discount / oldQty) * item.quantity;
      }
      setReturnedItems([...returnedItems]);
    } else {
      setReturnedItems(
        returnedItems.filter(
          (r) =>
            !(
              r.itemId === item.itemId &&
              r.variantId === item.variantId &&
              r.size === item.size
            ),
        ),
      );
    }
  };

  const removeFromReplacement = (item: ExchangeItem) => {
    if (item.quantity > 1) {
      item.quantity -= 1;
      if (item.discount) {
        const oldQty = item.quantity + 1;
        item.discount = (item.discount / oldQty) * item.quantity;
      }
      setReplacementItems([...replacementItems]);
    } else {
      setReplacementItems(
        replacementItems.filter(
          (r) =>
            !(
              r.itemId === item.itemId &&
              r.variantId === item.variantId &&
              r.size === item.size
            ),
        ),
      );
    }
  };

  const handleProcessExchange = async () => {
    if (!returnedItems.length) {
      setError("Please select at least one item to return");
      return;
    }

    setProcessing(true);
    try {
      const payload = {
        originalOrderId: orderData?.orderId,
        stockId: selectedStockId,
        returnedItems: returnedItems.map((r) => ({
          ...r,
          condition: r.condition || "RESTOCKABLE",
        })),
        replacementItems,
        notes,
        paymentMethod: priceDifference > 0 ? paymentMethod : undefined,
        paymentReceived: priceDifference > 0 ? priceDifference : 0,
        refundMethod: priceDifference < 0 ? refundMethod : undefined,
        sendNotification,
      };

      const { data } = await api.post("/api/v1/pos/exchange", payload);

      if (data.success) {
        setCompletedExchange(data.exchange || null);
        setCompletedCreditNote(data.creditNote || null);
        setSuccess(true);
      } else {
        setError(data.message || "Exchange failed");
      }
    } catch (err: any) {
      setError(err?.response?.data?.message || err.message);
    } finally {
      setProcessing(false);
    }
  };

  const handlePrintExchangeReceipt = async () => {
    if (!completedExchange) return;
    try {
      if (isTauriApp()) {
        await printExchangeDirect(completedExchange, completedCreditNote);
        toast.success("Exchange receipt printed!");
        return;
      }
      const blob = await pdf(
        <POSExchangeReceiptPDF exchange={completedExchange} creditNote={completedCreditNote} />
      ).toBlob();
      window.open(URL.createObjectURL(blob), "_blank");
    } catch (err: any) {
      toast.error(
        err?.message ||
          String(err) ||
          (isTauriApp()
            ? "Failed to print exchange receipt"
            : "Failed to generate exchange receipt PDF"),
      );
    }
  };

  const handleClose = () => {
    setOrderId("");
    setOrderData(null);
    setEligible(false);
    setWorkingDays(null);
    setError(null);
    setReturnedItems([]);
    setReplacementItems([]);
    setSearchQuery("");
    setSearchResults([]);
    setSuccess(false);
    setCompletedExchange(null);
    setCompletedCreditNote(null);
    setRefundMethod("STORE_CREDIT");
    setNotes("");
    onClose();
  };

  const eligibleOrderColumns = [
    {
      title: "Order ID",
      dataIndex: "orderId",
      key: "orderId",
      render: (id: string) => <span className="font-semibold font-mono">#{id}</span>,
    },
    {
      title: "Date & Time",
      dataIndex: "createdAt",
      key: "createdAt",
      render: (date: string) => (
        <span className="font-mono text-xs">{formatSLDate(date)}</span>
      ),
    },
    {
      title: "Items",
      dataIndex: "items",
      key: "items",
      render: (items: any[]) => `${items?.length || 0} items`,
    },
    {
      title: "Total",
      dataIndex: "total",
      key: "total",
      align: "right" as const,
      render: (total: number) => (
        <span className="font-mono font-semibold">Rs. {total?.toLocaleString()}</span>
      ),
    },
    {
      title: "Window",
      dataIndex: "createdAt",
      key: "window",
      render: (date: string) => {
        const wd = countSLWorkingDaysBetween(date);
        return (
          <Tag color="green" className="m-0 font-mono text-[10px]">
            {wd === 0 ? "Today" : `${wd}d ago`}
          </Tag>
        );
      },
    },
    {
      title: "Action",
      key: "action",
      align: "center" as const,
      render: (_: any, record: any) => (
        <button
          type="button"
          onClick={() => void handleSearchOrder(record.orderId)}
          disabled={loading}
          className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-surface hover:bg-brand text-brand hover:text-white border border-card-border hover:border-brand transition-colors cursor-pointer disabled:opacity-50"
          title="Select Order for Exchange"
          aria-label="Select Order for Exchange"
        >
          <IconArrowsExchange size={17} />
        </button>
      ),
    },
  ];

  const returnColumns = [
    {
      title: "Item",
      dataIndex: "name",
      key: "name",
      render: (name: string, record: any) => {
        const unitDiscount = (record.discount || 0) / (record.quantity || 1);
        const soldPrice = (record.price || 0) - unitDiscount;
        return (
          <div>
            <p className="font-semibold">{name}</p>
            <div className="flex items-center gap-2">
              <span className="text-[10px] text-text-muted line-through font-mono">
                Rs. {record.price?.toLocaleString()}
              </span>
              <span className="text-xs font-bold text-brand font-mono">
                Rs. {soldPrice.toLocaleString()}
              </span>
            </div>
          </div>
        );
      },
    },
    { title: "Size", dataIndex: "size", key: "size" },
    {
      title: "Qty",
      key: "qty",
      render: (_: any, record: any) => {
        const returned = returnedItems.find(
          (r) =>
            r.itemId === record.itemId &&
            r.variantId === record.variantId &&
            r.size === record.size,
        );
        const limit = record.maxQuantity ?? record.quantity;
        return `${returned?.quantity || 0} / ${limit}`;
      },
    },
    {
      title: "Condition",
      key: "condition",
      render: (_: any, record: any) => {
        const idx = returnedItems.findIndex(
          (r) =>
            r.itemId === record.itemId &&
            r.variantId === record.variantId &&
            r.size === record.size,
        );
        if (idx < 0) return <span className="text-[10px] text-text-muted">—</span>;
        return (
          <Segmented
            size="small"
            value={returnedItems[idx].condition || "RESTOCKABLE"}
            options={[
              { label: "Restock", value: "RESTOCKABLE" },
              { label: "Damaged", value: "DAMAGED" },
            ]}
            onChange={(val) => {
              const next = [...returnedItems];
              next[idx] = { ...next[idx], condition: val as "RESTOCKABLE" | "DAMAGED" };
              setReturnedItems(next);
            }}
          />
        );
      },
    },
    {
      title: "",
      key: "action",
      render: (_: any, record: any) => {
        const returned = returnedItems.find(
          (r) =>
            r.itemId === record.itemId &&
            r.variantId === record.variantId &&
            r.size === record.size,
        );
        const limit = record.maxQuantity ?? record.quantity;
        return (
          <div className="flex gap-1">
            <button
              onClick={() => returned && removeFromReturn(returned)}
              disabled={!returned}
              className="p-1 text-brand hover:text-brand-hover disabled:text-border-strong bg-transparent border-none cursor-pointer"
            >
              <IconMinus size={16} />
            </button>
            <button
              onClick={() => addToReturn(record)}
              disabled={(returned?.quantity || 0) >= limit}
              className="p-1 text-brand hover:text-brand-hover disabled:text-border-strong bg-transparent border-none cursor-pointer"
            >
              <IconPlus size={16} />
            </button>
          </div>
        );
      },
    },
  ];

  const replacementColumns = [
    {
      title: "Item",
      dataIndex: "name",
      key: "name",
      render: (name: string, record: ExchangeItem) => {
        const unitDiscount = (record.discount || 0) / (record.quantity || 1);
        const soldPrice = (record.price || 0) - unitDiscount;
        return (
          <div>
            <p className="font-semibold">{name}</p>
            <div className="flex items-center gap-2">
              <span className="text-[10px] text-text-muted line-through font-mono">
                Rs. {record.price?.toLocaleString()}
              </span>
              <span className="text-xs font-bold text-brand font-mono">
                Rs. {soldPrice.toLocaleString()}
              </span>
            </div>
          </div>
        );
      },
    },
    { title: "Size", dataIndex: "size", key: "size" },
    { title: "Qty", dataIndex: "quantity", key: "quantity" },
    {
      title: "",
      key: "action",
      render: (_: any, record: ExchangeItem) => (
        <button
          onClick={() => removeFromReplacement(record)}
          className="p-1 text-red-500 hover:text-red-700"
        >
          <IconMinus size={16} />
        </button>
      ),
    },
  ];

  return (
    <Modal
      {...POS_FULLSCREEN_MODAL_PROPS}
      open={open}
      onCancel={handleClose}
      footer={null}
      closeIcon={null}
    >
      {/* Header */}
      <div className="flex justify-between items-center gap-3 px-4 py-3.5 sm:px-6 sm:py-5 border-b border-white/15 bg-brand text-[#f7f6f2] shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-[10px] bg-white/12 border border-white/20 flex items-center justify-center text-[#f7f6f2] shrink-0">
            <IconArrowsExchange size={20} />
          </div>
          <div className="min-w-0">
            <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-white/75 block mb-0.5 truncate font-mono">
              RETURN &amp; EXCHANGE PROTOCOL
            </span>
            <h2 className="text-base sm:text-xl font-bold text-[#f7f6f2] tracking-tight leading-tight m-0 truncate font-display">
              Item Exchange
            </h2>
          </div>
        </div>
        <button
          type="button"
          onClick={handleClose}
          className="flex items-center justify-center w-8 h-8 rounded-full text-white/75 hover:text-white hover:bg-white/12 transition-colors cursor-pointer shrink-0 border-none bg-transparent"
        >
          <IconX size={20} />
        </button>
      </div>

      {/* Content With Internal Scroll */}
      <div className="p-3.5 sm:p-6 overflow-y-auto flex-1 min-h-0 bg-card">
        {success ? (
          <div className="text-center py-8">
            <div className="w-16 h-16 rounded-full bg-emerald-50 text-brand border border-emerald-200 flex items-center justify-center mx-auto mb-3">
              <IconCheck size={36} />
            </div>
            <h3 className="text-xl font-bold tracking-tight mt-2 text-text-main font-display">EXCHANGE COMPLETED</h3>
            <p className="text-text-sub text-xs mt-1 font-medium">
              The exchange has been processed and inventory updated successfully.
            </p>
            {priceDifference < 0 ? (
              <div className="mt-5 p-5 rounded-2xl border border-emerald-300 bg-emerald-50 inline-block shadow-xs">
                <p className="font-bold text-emerald-900 text-base font-mono">
                  {refundMethod === "STORE_CREDIT" ? "STORE CREDIT ISSUED" : `REFUND ISSUED (${refundMethod})`}: Rs.{" "}
                  {Math.abs(priceDifference).toLocaleString()}
                </p>
                <p className="text-xs text-emerald-700 font-mono mt-0.5">
                  Order #{orderData?.orderId} • Exchange {completedExchange?.id}
                  {completedCreditNote?.id ? ` • Credit Note ${completedCreditNote.id}` : ""}
                </p>
              </div>
            ) : priceDifference > 0 ? (
              <div className="mt-5 p-5 rounded-2xl border border-amber-300 bg-amber-50 inline-block shadow-xs">
                <p className="font-bold text-amber-900 text-base font-mono">
                  CUSTOMER PAID: Rs. {priceDifference.toLocaleString()} ({paymentMethod})
                </p>
              </div>
            ) : (
              <div className="mt-5 p-5 rounded-2xl border border-border-strong bg-surface inline-block shadow-xs">
                <p className="font-bold text-text-main text-base font-mono">
                  EVEN EXCHANGE COMPLETED (NO BALANCE DUE)
                </p>
              </div>
            )}
            <div className="flex flex-col-reverse sm:flex-row justify-center gap-2.5 mt-6">
              {isTauriApp() && completedExchange && (
                <Button
                  icon={<IconPrinter size={16} />}
                  onClick={handlePrintExchangeReceipt}
                  className="h-11 sm:h-12 px-6 rounded-[10px] font-bold text-xs uppercase tracking-wider border-brand text-brand hover:bg-panel w-full sm:w-auto font-mono"
                >
                  Print Exchange Receipt
                </Button>
              )}
              <Button
                type="primary"
                onClick={handleClose}
                className="h-11 sm:h-12 px-8 rounded-[10px] font-bold text-xs uppercase tracking-widest text-white !bg-brand hover:!bg-brand-hover w-full sm:w-auto font-mono"
              >
                Close
              </Button>
            </div>
          </div>
        ) : !orderData ? (
          <div className="max-w-7xl mx-auto w-full space-y-5">
            <div>
              <p className="text-xs font-semibold text-text-sub mb-3 uppercase tracking-wider font-mono">
                Enter the order ID to look up and verify eligibility (within 14 working days)
              </p>
              <div className="flex flex-col sm:flex-row gap-2">
                <Input
                  size="large"
                  allowClear
                  placeholder="Enter Order ID (e.g. 261214734463)"
                  value={orderId}
                  onChange={(e) => setOrderId(e.target.value)}
                  onPressEnter={() => void handleSearchOrder()}
                  className="rounded-[10px] font-mono font-bold"
                />
                <Button
                  type="primary"
                  size="large"
                  onClick={() => void handleSearchOrder()}
                  loading={loading}
                  disabled={!orderId.trim()}
                  className="rounded-[10px] font-bold text-xs uppercase tracking-wider !text-white !bg-brand hover:!bg-brand-hover disabled:!bg-brand/50 disabled:!text-white/80 border-none w-full sm:w-auto sm:min-w-[100px]"
                >
                  <IconSearch size={20} className="text-white" />
                </Button>
              </div>

              {error && (
                <Alert message={error} type="error" className="mt-3" showIcon />
              )}

              {workingDays !== null && !eligible && (
                <Alert
                  message={`Order is ${workingDays} working days old. Exchange window is 14 working days.`}
                  type="warning"
                  className="mt-3"
                  showIcon
                  icon={<IconAlertCircle size={18} />}
                />
              )}
            </div>

            <div className="space-y-2.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-text-main font-mono px-1 m-0">
                Eligible Recent Orders (Within 14 Working Days)
              </p>

              {loadingEligible ? (
                <div className="flex justify-center py-8">
                  <Spin size="large" />
                </div>
              ) : eligibleOrders.length === 0 ? (
                <div className="flex justify-center py-8 border border-card-border rounded-2xl bg-surface">
                  <p className="text-text-muted font-mono text-xs uppercase m-0">
                    No eligible completed orders found in the last 14 working days
                  </p>
                </div>
              ) : (
                <>
                  <div className="hidden sm:block">
                    <Table
                      dataSource={eligibleOrders}
                      columns={eligibleOrderColumns}
                      rowKey="orderId"
                      size="small"
                      pagination={false}
                      scroll={{ x: 540 }}
                    />
                  </div>
                  <div className="sm:hidden space-y-2.5">
                    {eligibleOrders.map((record: any) => {
                      const wd = countSLWorkingDaysBetween(record.createdAt);
                      return (
                        <div
                          key={record.orderId}
                          className="bg-card border border-card-border rounded-2xl p-3.5 shadow-xs space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono font-bold text-xs text-text-main">
                              #{record.orderId}
                            </span>
                            <Tag color="green" className="m-0 font-mono text-[10px]">
                              {wd === 0 ? "Today" : `${wd}d ago`}
                            </Tag>
                          </div>
                          <div className="flex items-center justify-between text-xs text-text-muted font-mono">
                            <span>
                              {formatSLDate(record.createdAt)} • {record.items?.length || 0} items
                            </span>
                            <span className="font-bold text-text-main">
                              Rs. {record.total?.toLocaleString()}
                            </span>
                          </div>
                          <Button
                            type="primary"
                            size="small"
                            icon={<IconArrowsExchange size={15} />}
                            loading={loading}
                            onClick={() => void handleSearchOrder(record.orderId)}
                            className="w-full h-9 rounded-[10px] font-bold text-xs !bg-brand hover:!bg-brand-hover !text-white border-none"
                          >
                            Select Order
                          </Button>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {/* Order Info */}
            <div className="p-3.5 border border-card-border rounded-xl bg-surface flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <p className="text-[10px] font-bold text-text-muted uppercase m-0 font-mono">Order</p>
                <p className="text-base sm:text-lg font-extrabold m-0 font-mono text-text-main">{orderData.orderId}</p>
              </div>
              <div className="sm:text-right">
                <Tag color="green" className="m-0 font-mono">{workingDays} working days ago</Tag>
                <p className="text-sm font-bold mt-1 m-0 font-mono text-text-main">
                  Total: Rs. {orderData.total?.toLocaleString()}
                </p>
              </div>
            </div>

            {error && <Alert message={error} type="error" showIcon />}

            {/* Two Column Layout */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Left: Items to Return */}
              <div className="min-w-0">
                <p className="text-xs font-bold uppercase mb-2 font-mono text-text-main">
                  Items to Return
                </p>
                <div className="hidden md:block">
                  <Table
                    dataSource={orderData.items}
                    columns={returnColumns}
                    rowKey={(record, idx) =>
                      `${record.itemId}-${record.variantId}-${record.size}-${idx}`
                    }
                    size="small"
                    pagination={false}
                    scroll={{ x: 480 }}
                  />
                </div>
                <div className="md:hidden space-y-2">
                  {orderData.items.map((record: any, idx: number) => {
                    const retIdx = returnedItems.findIndex(
                      (r) =>
                        r.itemId === record.itemId &&
                        r.variantId === record.variantId &&
                        r.size === record.size,
                    );
                    const returned = retIdx >= 0 ? returnedItems[retIdx] : null;
                    const limit = record.maxQuantity ?? record.quantity;
                    const unitDiscount = (record.discount || 0) / (record.quantity || 1);
                    const soldPrice = (record.price || 0) - unitDiscount;

                    return (
                      <div
                        key={`${record.itemId}-${record.variantId}-${record.size}-${idx}`}
                        className="p-3 bg-card border border-card-border rounded-xl space-y-2 text-xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-bold text-text-main m-0 break-words">{record.name}</p>
                            <p className="text-[11px] text-text-sub font-mono m-0">
                              Size: {record.size || "-"} • Rs. {soldPrice.toLocaleString()}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => returned && removeFromReturn(returned)}
                              disabled={!returned}
                              className="w-7 h-7 rounded-lg border border-card-border flex items-center justify-center text-brand disabled:text-border-strong bg-card cursor-pointer"
                            >
                              <IconMinus size={14} />
                            </button>
                            <span className="font-mono font-bold text-xs min-w-[36px] text-center text-text-main">
                              {returned?.quantity || 0}/{limit}
                            </span>
                            <button
                              type="button"
                              onClick={() => addToReturn(record)}
                              disabled={(returned?.quantity || 0) >= limit}
                              className="w-7 h-7 rounded-lg border border-card-border flex items-center justify-center text-brand disabled:text-border-strong bg-card cursor-pointer"
                            >
                              <IconPlus size={14} />
                            </button>
                          </div>
                        </div>
                        {returned && (
                          <Segmented
                            size="small"
                            block
                            value={returned.condition || "RESTOCKABLE"}
                            options={[
                              { label: "Restockable", value: "RESTOCKABLE" },
                              { label: "Damaged", value: "DAMAGED" },
                            ]}
                            onChange={(val) => {
                              const next = [...returnedItems];
                              next[retIdx] = {
                                ...next[retIdx],
                                condition: val as "RESTOCKABLE" | "DAMAGED",
                              };
                              setReturnedItems(next);
                            }}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
                <p className="font-bold mt-2 font-mono text-xs sm:text-sm text-text-main">
                  Return Value: Rs. {returnTotal.toLocaleString()}
                </p>
              </div>

              {/* Right: Replacement Items */}
              <div className="min-w-0">
                <p className="text-xs font-bold uppercase mb-2 font-mono text-text-main">
                  Replacement Items
                </p>
                <form
                  onSubmit={handleProductSearch}
                  className="flex gap-2 mb-3"
                >
                  <Input
                    placeholder="Search replacement product by name or SKU..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="rounded-[10px] font-medium"
                  />
                  <Button
                    type="primary"
                    htmlType="submit"
                    loading={searching}
                    className="rounded-[10px] font-bold text-xs uppercase tracking-wider !text-white !bg-brand hover:!bg-brand-hover border-none shrink-0"
                  >
                    <IconSearch size={18} className="text-white" />
                  </Button>
                </form>

                {searchResults.length > 0 && (
                  <div className="max-h-48 overflow-y-auto border border-card-border rounded-xl mb-3 overflow-hidden bg-card">
                    {searchResults.map((prod) => (
                      <div
                        key={prod.id}
                        onClick={() => handleSelectProduct(prod)}
                        className="p-2.5 cursor-pointer hover:bg-panel flex justify-between gap-2 border-b border-card-border last:border-b-0 transition-colors"
                      >
                        <p className="font-bold text-xs sm:text-sm text-text-main m-0 break-words">{prod.name}</p>
                        <p className="text-xs sm:text-sm font-bold text-text-main m-0 shrink-0 font-mono">
                          Rs. {prod.sellingPrice?.toLocaleString()}
                        </p>
                      </div>
                    ))}
                  </div>
                )}

                {replacementItems.length > 0 ? (
                  <>
                    <div className="hidden md:block">
                      <Table
                        dataSource={replacementItems}
                        columns={replacementColumns}
                        rowKey={(record, idx) =>
                          `${record.itemId}-${record.variantId}-${record.size}-${idx}`
                        }
                        size="small"
                        pagination={false}
                        scroll={{ x: 420 }}
                      />
                    </div>
                    <div className="md:hidden space-y-2">
                      {replacementItems.map((record, idx) => {
                        const unitDiscount = (record.discount || 0) / (record.quantity || 1);
                        const soldPrice = (record.price || 0) - unitDiscount;
                        return (
                          <div
                            key={`${record.itemId}-${record.variantId}-${record.size}-${idx}`}
                            className="p-3 bg-card border border-card-border rounded-xl flex items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="font-bold text-text-main m-0 break-words">{record.name}</p>
                              <p className="text-[11px] text-text-sub font-mono m-0">
                                Size: {record.size} • Qty: {record.quantity} • Rs. {soldPrice.toLocaleString()}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => removeFromReplacement(record)}
                              className="w-7 h-7 rounded-lg border border-red-200 flex items-center justify-center text-red-600 bg-card cursor-pointer shrink-0"
                            >
                              <IconMinus size={14} />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </>
                ) : (
                  <Alert
                    message="Select products to add as replacements"
                    type="info"
                  />
                )}
                <p className="font-bold text-xs uppercase tracking-wider mt-2 text-text-main font-mono">
                  Replacement Value: <span className="font-mono text-sm">Rs. {replacementTotal.toLocaleString()}</span>
                </p>
              </div>
            </div>

            {/* Notes */}
            <Input
              placeholder="Exchange reason / notes (optional)"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="rounded-[10px] font-medium"
            />

            {/* Price Difference Summary */}
            <div className="border-t border-card-border pt-4 mt-2">
              <div
                className={`p-3.5 sm:p-5 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 shadow-xs ${
                  priceDifference < 0
                    ? "bg-emerald-50 border-emerald-300"
                    : priceDifference > 0
                    ? "bg-amber-50 border-amber-300"
                    : "bg-surface border-border-strong"
                }`}
              >
                <div>
                  <p
                    className={`text-sm font-bold tracking-wider uppercase font-mono ${
                      priceDifference < 0
                        ? "text-emerald-900"
                        : priceDifference > 0
                        ? "text-amber-900"
                        : "text-text-main"
                    }`}
                  >
                    {priceDifference < 0
                      ? "EXCHANGE CREDIT CREATED"
                      : priceDifference > 0
                      ? "CUSTOMER OWES"
                      : "EVEN EXCHANGE (BALANCED)"}
                  </p>
                  {priceDifference < 0 && (
                    <p className="text-xs text-emerald-700 font-medium mt-0.5">
                      Store credit balance of Rs. {Math.abs(priceDifference).toLocaleString()} will be issued to customer.
                    </p>
                  )}
                </div>
                <p
                  className={`text-2xl font-extrabold tracking-tight font-mono ${
                    priceDifference < 0
                      ? "text-emerald-700"
                      : priceDifference > 0
                      ? "text-amber-800"
                      : "text-text-main"
                  }`}
                >
                  Rs. {Math.abs(priceDifference).toLocaleString()}
                </p>
              </div>
            </div>

            {/* Refund/Credit Method Selection */}
            {isRefundRequired && (
              <div className="p-4 border border-emerald-200 rounded-2xl bg-emerald-50/60">
                <p className="text-[10px] font-bold uppercase tracking-[0.15em] mb-2.5 text-emerald-900 font-mono">
                  Select Refund / Credit Settlement Method (Rs. {Math.abs(priceDifference).toLocaleString()})
                </p>
                <div className="flex gap-2 flex-wrap">
                  {[
                    { value: "STORE_CREDIT", label: "Store Credit" },
                    { value: "CASH", label: "Cash Refund" },
                    { value: "BANK_TRANSFER", label: "Bank Transfer" },
                  ].map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setRefundMethod(opt.value as any)}
                      className={`px-4 py-2 border-2 rounded-[10px] font-bold text-xs uppercase tracking-wider transition-colors font-mono cursor-pointer ${
                        refundMethod === opt.value
                          ? "border-brand bg-brand text-white shadow-xs"
                          : "border-card-border hover:border-brand text-text-main bg-card"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <Checkbox
              checked={sendNotification}
              onChange={(e) => setSendNotification(e.target.checked)}
              className="text-xs font-bold text-text-sub"
            >
              Send Exchange & Credit Note SMS if customer phone is on file
            </Checkbox>

            {/* Payment Method Selection for Outstanding Balance */}
            {priceDifference > 0 && (
              <div className="p-4 border border-card-border rounded-2xl bg-surface">
                <p className="text-[10px] font-bold uppercase tracking-[0.15em] mb-2.5 text-text-muted font-mono">
                  Select Payment Method for Outstanding Balance
                </p>
                <div className="flex gap-2 flex-wrap">
                  {paymentMethods.map((pm) => (
                    <button
                      key={pm.paymentId}
                      onClick={() => setPaymentMethod(pm.name)}
                      className={`px-4 py-2 border-2 rounded-[10px] font-bold text-xs uppercase tracking-wider transition-colors font-mono cursor-pointer ${
                        paymentMethod === pm.name
                          ? "border-brand bg-brand text-white shadow-xs"
                          : "border-card-border hover:border-brand text-text-main bg-card"
                      }`}
                    >
                      {pm.name}
                    </button>
                  ))}
                  {paymentMethods.length === 0 && (
                    <p className="text-red-600 text-xs">
                      No payment methods available.
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Footer */}
      {orderData && !success && (
        <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 sm:gap-3 p-3.5 sm:p-5 border-t border-card-border bg-surface shrink-0">
          <Button
            onClick={handleClose}
            className="h-11 sm:h-12 px-6 rounded-[10px] font-bold text-xs uppercase tracking-wider text-text-sub hover:text-text-main hover:bg-panel border-border-strong w-full sm:w-auto"
          >
            Cancel
          </Button>
          <Button
            type="primary"
            onClick={handleProcessExchange}
            loading={processing}
            disabled={
              returnedItems.length === 0 ||
              (priceDifference > 0 && !paymentMethod)
            }
            className="h-11 sm:h-12 px-8 rounded-[10px] font-bold text-xs uppercase tracking-widest text-white !bg-brand hover:!bg-brand-hover disabled:!bg-panel disabled:!text-text-muted transition-colors w-full sm:w-auto font-mono"
          >
            PROCESS EXCHANGE
          </Button>
        </div>
      )}

      <POSVariantDialog
        open={showVariantDialog}
        onClose={() => setShowVariantDialog(false)}
        product={selectedProduct}
        onAddToCart={handleAddReplacement}
      />
    </Modal>
  );
}
