import React, { useState, useEffect, useCallback, useRef } from "react";
import { Modal, Input, Button, Table, Spin, Tag, Select, InputNumber, Segmented, Alert } from "antd";
import { POS_FULLSCREEN_MODAL_PROPS } from "./fullscreenModalProps";
import {
  IconSearch,
  IconX,
  IconEye,
  IconPrinter,
  IconArrowLeft,
  IconSend,
  IconRotate,
  IconCircleX,
  IconRefresh,
} from "@tabler/icons-react";
import toast from "react-hot-toast";
import api from "@/lib/api";
import { pdf } from "@react-pdf/renderer";
import POSInvoicePDF from "./POSInvoicePDF";
import { Order } from "@/model/Order";
import { usePOS } from "../context/POSContext";
import { isTauriApp, printInvoiceDirect } from "@/lib/printer";

import { formatSLDate, getCurrentSLDateString, parseSLDate } from "../utils/date";

interface POSInvoiceDialogProps {
  open: boolean;
  onClose: () => void;
}

export default function POSInvoiceDialog({
  open,
  onClose,
}: POSInvoiceDialogProps) {
  const { selectedStockId } = usePOS();
  const desktopMode = isTauriApp();
  const [searchQuery, setSearchQuery] = useState("");
  const searchQueryRef = useRef("");
  useEffect(() => {
    searchQueryRef.current = searchQuery;
  }, [searchQuery]);
  const [invoices, setInvoices] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [invoiceUrl, setInvoiceUrl] = useState<string | null>(null);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [eBillPhone, setEBillPhone] = useState("");
  const [eBillSending, setEBillSending] = useState(false);
  const [eBillSent, setEBillSent] = useState(false);
  const [receiptMode, setReceiptMode] = useState<"choice" | "physical" | "ebill" | "return" | "void">("choice");
  const [actionLoading, setActionLoading] = useState(false);
  const [voidReason, setVoidReason] = useState("CASHIER_ERROR");
  const [voidRefundMethod, setVoidRefundMethod] = useState("CASH");
  const [returnReason, setReturnReason] = useState("WRONG_SIZE_FIT");
  const [returnRefundMethod, setReturnRefundMethod] = useState("CASH");
  const [returnItemsState, setReturnItemsState] = useState<Array<{ itemId: string; variantId: string; name: string; size: string; maxQty: number; qty: number; condition: "RESTOCKABLE" | "DAMAGED" }>>([]);

  useEffect(() => {
    return () => {
      if (invoiceUrl) URL.revokeObjectURL(invoiceUrl);
    };
  }, [invoiceUrl]);

  const loadTodayRecentOrders = useCallback(async () => {
    setLoading(true);
    setSearched(false);
    setInvoiceUrl(null);
    const todaySL = getCurrentSLDateString();

    const getTodayOfflineOrders = (): Order[] => {
      try {
        const queueStr = localStorage.getItem("neverbePOSOfflineQueue");
        const queue: unknown = queueStr ? JSON.parse(queueStr) : [];
        if (!Array.isArray(queue)) return [];
        return (queue as Order[]).filter((o) => {
          if (!o?.orderId) return false;
          if (selectedStockId && o.stockId && o.stockId !== selectedStockId) {
            return false;
          }
          return getCurrentSLDateString(parseSLDate(o.createdAt)) === todaySL;
        });
      } catch {
        return [];
      }
    };

    const mergeAndSortRecent = (remoteList: Order[], offlineList: Order[]) => {
      const seen = new Set<string>();
      const combined: Order[] = [];
      for (const ord of [...offlineList, ...remoteList]) {
        const key = String(ord?.orderId || "").toLowerCase();
        if (!key || seen.has(key)) continue;
        seen.add(key);
        combined.push(ord);
      }
      combined.sort(
        (a, b) =>
          parseSLDate(b?.createdAt).getTime() - parseSLDate(a?.createdAt).getTime(),
      );
      return combined.slice(0, 10);
    };

    const offlineToday = getTodayOfflineOrders();

    try {
      if (navigator.onLine) {
        let remote: Order[] = [];
        try {
          const { data } = await api.get("/api/v1/pos/orders", {
            params: {
              ...(selectedStockId ? { stockId: selectedStockId } : {}),
              startDate: todaySL,
              endDate: todaySL,
              from: "Store",
              limit: 10,
            },
          });
          const list = data?.data || data?.dataList || data;
          remote = Array.isArray(list) ? (list as Order[]) : [];
        } catch {
          const res = await api.get("/api/v1/erp/orders", {
            params: {
              ...(selectedStockId ? { stockId: selectedStockId } : {}),
              startDate: todaySL,
              endDate: todaySL,
              from: "Store",
              page: 1,
              size: 10,
            },
          });
          const list = res.data?.data || res.data?.dataList || res.data;
          remote = Array.isArray(list) ? (list as Order[]) : [];
        }
        setInvoices(mergeAndSortRecent(remote, offlineToday));
      } else {
        setInvoices(mergeAndSortRecent([], offlineToday));
      }
    } catch (error) {
      console.error("Failed to load today's recent invoices:", error);
      setInvoices(mergeAndSortRecent([], offlineToday));
    } finally {
      setLoading(false);
    }
  }, [selectedStockId]);

  useEffect(() => {
    if (open && !selectedOrder && !searchQueryRef.current.trim()) {
      void loadTodayRecentOrders();
    }
  }, [open, selectedOrder, loadTodayRecentOrders]);

  const handleSearch = async () => {
    const q = searchQuery.trim();
    if (!q) {
      await loadTodayRecentOrders();
      return;
    }

    setLoading(true);
    setSearched(true);
    setInvoiceUrl(null);
    try {
      if (navigator.onLine) {
        const { data } = await api.get(`/api/v1/pos/orders/${encodeURIComponent(q)}`);
        if (data && data.orderId) {
          setInvoices([data]);
        } else if (Array.isArray(data)) {
          setInvoices(data);
        } else {
          setInvoices([]);
        }
      } else {
        const queueStr = localStorage.getItem("neverbePOSOfflineQueue");
        const queue = queueStr ? JSON.parse(queueStr) : [];
        const matching = queue.filter((o: any) => o.orderId.toLowerCase().includes(q.toLowerCase()));
        setInvoices(matching);
      }
    } catch (error) {
      console.error("Failed to search invoices:", error);
      const queueStr = localStorage.getItem("neverbePOSOfflineQueue");
      const queue = queueStr ? JSON.parse(queueStr) : [];
      const matching = queue.filter((o: any) => o.orderId.toLowerCase().includes(q.toLowerCase()));
      setInvoices(matching);
    } finally {
      setLoading(false);
    }
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      handleSearch();
    }
  };

  const handleClose = () => {
    setSearchQuery("");
    setInvoices([]);
    setSearched(false);
    setInvoiceUrl(null);
    setSelectedOrder(null);
    setReceiptMode("choice");
    onClose();
  };

  const handleViewInvoice = async (order: Order) => {
    try {
      if (!order || !order.items) {
        toast.error("Invalid order data");
        return;
      }

      setSelectedOrder(order);
      setEBillPhone("");
      setEBillSent(false);
      setReceiptMode("choice");
      setInvoiceUrl(null);
      setReturnItemsState(
        (order.items || []).map((it: any) => ({
          itemId: it.itemId,
          variantId: it.variantId || "",
          name: it.name,
          size: it.size || "",
          maxQty: it.quantity || 1,
          qty: 0,
          condition: "RESTOCKABLE" as const,
        }))
      );
    } catch (err) {
      console.error("Failed to select invoice", err);
    }
  };

  const generatePhysicalBill = async () => {
    if (!selectedOrder) return;
    setLoading(true);
    try {
      if (isTauriApp()) {
        await printInvoiceDirect(selectedOrder);
        toast.success("Receipt reprinted!");
        return;
      }
      const blob = await pdf(<POSInvoicePDF order={selectedOrder} />).toBlob();
      const url = URL.createObjectURL(blob);
      setInvoiceUrl(url);
      setReceiptMode("physical");
    } catch (err: any) {
      console.error("Failed to print invoice", err);
      toast.error(
        err?.message ||
          String(err) ||
          (isTauriApp() ? "Failed to print receipt" : "Failed to generate invoice PDF"),
      );
    } finally {
      setLoading(false);
    }
  };

  const handlePrint = () => {
    if (invoiceUrl) {
      const printWindow = window.open(invoiceUrl, "_blank");
      if (printWindow) {
        printWindow.onload = () => printWindow.focus();
      } else {
        alert("Popup blocked! Please allow popups to print invoices.");
      }
    }
  };

  const handleBack = () => {
    setInvoiceUrl(null);
    setSelectedOrder(null);
  };

  const handleSendEBill = async () => {
    if (!eBillPhone.trim() || eBillPhone.length < 9) {
      toast.error("Please enter a valid phone number");
      return;
    }
    setEBillSending(true);
    try {
      await api.post("/api/v1/pos/ebill", {
        orderId: selectedOrder?.orderId,
        phone: eBillPhone.trim(),
      });
      toast.success("eBill sent successfully!");
      setEBillSent(true);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "Failed to send eBill");
    } finally {
      setEBillSending(false);
    }
  };

  const handleProcessReturn = async () => {
    if (!selectedOrder) return;
    const itemsToReturn = returnItemsState.filter((i) => i.qty > 0);
    if (itemsToReturn.length === 0) {
      toast.error("Select at least one item quantity to return");
      return;
    }
    setActionLoading(true);
    try {
      const { data } = await api.post(`/api/v1/pos/orders/${selectedOrder.orderId}/return`, {
        reason: returnReason,
        refundMethod: returnRefundMethod,
        stockId: selectedOrder.stockId,
        items: itemsToReturn.map((i) => ({
          itemId: i.itemId,
          variantId: i.variantId,
          size: i.size,
          quantity: i.qty,
          condition: i.condition,
        })),
      });
      toast.success(
        data?.creditNote?.id
          ? `Return ${data.return?.id} & Credit Note ${data.creditNote.id} issued!`
          : "POS Return processed!"
      );
      if (data?.order) setSelectedOrder(data.order);
      setReceiptMode("choice");
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "Failed to process POS return");
    } finally {
      setActionLoading(false);
    }
  };

  const handleVoidOrder = async () => {
    if (!selectedOrder) return;
    setActionLoading(true);
    try {
      const { data } = await api.post(`/api/v1/pos/orders/${selectedOrder.orderId}/void`, {
        reason: voidReason,
        refundMethod: voidRefundMethod,
        restock: true,
        isVoid: true,
      });
      toast.success(
        data?.creditNote?.id
          ? `Order #${selectedOrder.orderId} voided & Credit Note ${data.creditNote.id} issued!`
          : `Order #${selectedOrder.orderId} voided!`
      );
      if (data?.order) setSelectedOrder(data.order);
      setReceiptMode("choice");
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "Failed to void POS order");
    } finally {
      setActionLoading(false);
    }
  };

  const statusTagColor = (status: string) => {
    switch ((status || "").toLowerCase()) {
      case "completed":
        return "green";
      case "delivered":
        return "cyan";
      case "shipped":
        return "geekblue";
      case "processing":
        return "blue";
      case "pending":
        return "orange";
      case "returned":
        return "purple";
      case "cancelled":
      case "refused (rto)":
        return "red";
      default:
        return "default";
    }
  };

  const columns = [
    {
      title: "Invoice ID",
      dataIndex: "orderId",
      key: "orderId",
      render: (id: string) => <span className="font-semibold">#{id}</span>,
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
      render: (total: number) => `Rs. ${total?.toLocaleString()}`,
    },
    {
      title: "Status",
      dataIndex: "status",
      key: "status",
      render: (status: string) => (
        <Tag color={statusTagColor(status)}>{status}</Tag>
      ),
    },
    {
      title: "Action",
      key: "action",
      align: "center" as const,
      render: (_: any, record: any) => (
        <button
          onClick={() => handleViewInvoice(record)}
          className="text-brand hover:text-brand-hover transition-all cursor-pointer"
          title="View Invoice"
        >
          <IconEye size={18} />
        </button>
      ),
    },
  ];

  const footerButtons = [];
  if (selectedOrder) {
    if (receiptMode !== "choice") {
      footerButtons.push(
        <Button
          key="back-choice"
          onClick={() => {
            setReceiptMode("choice");
            setInvoiceUrl(null);
          }}
          className="h-10 px-6 rounded-xl font-medium"
        >
          Change Method
        </Button>
      );
    }
    
    if (desktopMode && receiptMode === "physical" && invoiceUrl) {
      footerButtons.push(
        <Button
          key="print"
          type="primary"
          onClick={handlePrint}
          icon={<IconPrinter size={18} />}
          className="h-10 px-6 rounded-[10px] font-bold text-xs uppercase tracking-wider text-white !bg-brand hover:!bg-brand-hover font-mono"
        >
          Print
        </Button>
      );
    }

    footerButtons.push(
      <Button
        key="close-order"
        onClick={() => {
          setSelectedOrder(null);
          setInvoiceUrl(null);
          setReceiptMode("choice");
        }}
        className="h-10 px-6 rounded-[10px] font-bold text-xs uppercase tracking-wider text-text-sub hover:text-text-main hover:bg-panel border-border-strong"
      >
        Back to Search
      </Button>
    );
  } else {
    footerButtons.push(
      <Button
        key="close-modal"
        onClick={handleClose}
        className="h-10 px-6 rounded-[10px] font-bold text-xs uppercase tracking-wider text-text-sub hover:text-text-main hover:bg-panel border-border-strong"
      >
        Close
      </Button>
    );
  }

  return (
    <Modal
      {...POS_FULLSCREEN_MODAL_PROPS}
      open={open}
      onCancel={handleClose}
      footer={
        <div className="flex flex-wrap justify-end gap-2 p-3 sm:p-4 border-t border-card-border bg-surface shrink-0">
          {footerButtons}
        </div>
      }
      closeIcon={null}
    >
      {/* Header */}
      <div className="flex justify-between items-center gap-3 px-4 py-3.5 sm:px-6 sm:py-5 border-b border-white/15 bg-brand text-[#f7f6f2] shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          {selectedOrder && receiptMode !== "choice" && (
            <button
              type="button"
              onClick={() => {
                setReceiptMode("choice");
                setInvoiceUrl(null);
              }}
              className="text-white/75 hover:text-white mr-1 transition-colors border-none bg-transparent cursor-pointer shrink-0"
            >
              <IconArrowLeft size={20} />
            </button>
          )}
          <div className="min-w-0">
            <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-white/75 block mb-0.5 truncate font-mono">
              ORDER REPRINT &amp; ARCHIVE
            </span>
            <h2 className="text-base sm:text-xl font-bold text-[#f7f6f2] tracking-tight leading-tight m-0 truncate font-display">
              {selectedOrder ? "Receipt Dispatch" : "Search Invoices"}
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
      <div className="p-0 flex-1 min-h-0 overflow-y-auto bg-card">
        {selectedOrder ? (
          <div className="flex flex-col items-center p-3.5 sm:p-6 bg-card max-w-6xl mx-auto w-full">
            <div className="text-center w-full bg-brand text-[#f7f6f2] border border-white/15 rounded-2xl p-4 sm:p-6 mb-4 sm:mb-6">
              <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-white/75 block mb-1 font-mono">
                ARCHIVED TRANSACTION
              </span>
              <h3 className="text-[#f7f6f2] font-bold text-lg sm:text-2xl tracking-tight mb-1 break-all font-mono">
                Invoice #{selectedOrder.orderId?.toUpperCase()}
              </h3>
              <p className="text-white/75 text-xs font-semibold uppercase tracking-wider font-mono">
                Status: {selectedOrder.status} ({selectedOrder.paymentStatus}) • Net: Rs.{" "}
                {(selectedOrder.netTotal ?? selectedOrder.total ?? 0).toLocaleString()}
              </p>
              {((selectedOrder.creditNotes && selectedOrder.creditNotes.length > 0) ||
                (selectedOrder.exchanges && selectedOrder.exchanges.length > 0)) && (
                <div className="mt-2 flex flex-wrap justify-center gap-1.5">
                  {(selectedOrder.exchanges || []).map((ex: any) => (
                    <Tag key={ex.id} color="green" className="font-mono text-[10px]">
                      Exchange {ex.id}
                    </Tag>
                  ))}
                  {(selectedOrder.creditNotes || []).map((cn: any) => (
                    <Tag key={cn.id} color="gold" className="font-mono text-[10px]">
                      Credit Note {cn.id}: Rs. {cn.amount?.toLocaleString()} ({cn.refundMethod})
                    </Tag>
                  ))}
                </div>
              )}
            </div>

            {receiptMode === "choice" && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full max-w-2xl px-0 sm:px-4 py-2 sm:py-4">
                {desktopMode && (
                  <button
                    type="button"
                    onClick={generatePhysicalBill}
                    className="group flex flex-col items-center justify-center p-4 sm:p-5 rounded-2xl border-2 border-card-border bg-card hover:border-brand hover:shadow-lg transition-all duration-200 w-full gap-2.5 cursor-pointer"
                  >
                    <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl bg-surface border border-card-border flex items-center justify-center text-text-main group-hover:bg-brand group-hover:text-white group-hover:border-brand transition-colors">
                      <IconPrinter size={26} />
                    </div>
                    <div className="flex flex-col items-center">
                      <span className="font-bold text-xs text-text-main uppercase font-mono">PRINT THERMAL</span>
                      <span className="text-[10px] font-bold uppercase text-text-muted mt-0.5 font-mono">Receipt Printer</span>
                    </div>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setReceiptMode("ebill")}
                  className="group flex flex-col items-center justify-center p-4 sm:p-5 rounded-2xl border-2 border-card-border bg-card hover:border-brand hover:shadow-lg transition-all duration-200 w-full gap-2.5 cursor-pointer"
                >
                  <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl bg-surface border border-card-border flex items-center justify-center text-text-main group-hover:bg-brand group-hover:text-white group-hover:border-brand transition-colors">
                    <IconSend size={26} />
                  </div>
                  <div className="flex flex-col items-center">
                    <span className="font-bold text-xs text-text-main uppercase font-mono">SEND eBILL SMS</span>
                    <span className="text-[10px] font-bold uppercase text-text-muted mt-0.5 font-mono">Digital Receipt</span>
                  </div>
                </button>

                {selectedOrder.allowedActions?.includes("return") && (
                  <button
                    type="button"
                    onClick={() => setReceiptMode("return")}
                    className="group flex flex-col items-center justify-center p-4 sm:p-5 rounded-2xl border-2 border-amber-200 bg-amber-50/40 hover:border-amber-600 hover:shadow-lg transition-all duration-200 w-full gap-2.5 cursor-pointer"
                  >
                    <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl bg-amber-100 flex items-center justify-center text-amber-800 group-hover:bg-amber-600 group-hover:text-white transition-colors">
                      <IconRotate size={26} />
                    </div>
                    <div className="flex flex-col items-center">
                      <span className="font-bold text-xs text-amber-900 uppercase font-mono">RETURN / CREDIT</span>
                      <span className="text-[10px] font-bold uppercase text-amber-700 mt-0.5 font-mono">Issue Credit Note</span>
                    </div>
                  </button>
                )}

                {selectedOrder.allowedActions?.includes("void") && (
                  <button
                    type="button"
                    onClick={() => setReceiptMode("void")}
                    className="group flex flex-col items-center justify-center p-4 sm:p-5 rounded-2xl border-2 border-rose-200 bg-rose-50/40 hover:border-rose-600 hover:shadow-lg transition-all duration-200 w-full gap-2.5 cursor-pointer"
                  >
                    <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl bg-rose-100 flex items-center justify-center text-rose-700 group-hover:bg-rose-600 group-hover:text-white transition-colors">
                      <IconCircleX size={26} />
                    </div>
                    <div className="flex flex-col items-center">
                      <span className="font-bold text-xs text-rose-900 uppercase font-mono">SAME-DAY VOID</span>
                      <span className="text-[10px] font-bold uppercase text-rose-600 mt-0.5 font-mono">Manager Void</span>
                    </div>
                  </button>
                )}
              </div>
            )}

            {receiptMode === "return" && (
              <div className="w-full max-w-2xl border border-card-border rounded-2xl p-3.5 sm:p-5 space-y-4 bg-surface">
                <h4 className="font-bold text-sm uppercase font-mono text-text-main">Process POS Return &amp; Credit Note</h4>
                <div className="divide-y divide-card-border border border-card-border rounded-xl bg-card">
                  {returnItemsState.map((it, idx) => (
                    <div key={`${it.itemId}-${it.size}-${idx}`} className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <div className="font-bold break-words text-text-main">{it.name}</div>
                        <div className="text-text-muted font-mono">Size: {it.size} • Max: {it.maxQty}</div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <InputNumber
                          min={0}
                          max={it.maxQty}
                          value={it.qty}
                          onChange={(val) => {
                            const next = [...returnItemsState];
                            next[idx] = { ...next[idx], qty: Number(val || 0) };
                            setReturnItemsState(next);
                          }}
                          className="w-16"
                        />
                        <Segmented
                          size="small"
                          value={it.condition}
                          options={[
                            { label: "Restock", value: "RESTOCKABLE" },
                            { label: "Damaged", value: "DAMAGED" },
                          ]}
                          onChange={(val) => {
                            const next = [...returnItemsState];
                            next[idx] = { ...next[idx], condition: val as "RESTOCKABLE" | "DAMAGED" };
                            setReturnItemsState(next);
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Select
                    value={returnReason}
                    onChange={setReturnReason}
                    options={[
                      { value: "WRONG_SIZE_FIT", label: "Wrong Size / Fit" },
                      { value: "DEFECTIVE", label: "Defective / Damaged" },
                      { value: "CUSTOMER_CHANGED_MIND", label: "Customer Changed Mind" },
                    ]}
                  />
                  <Select
                    value={returnRefundMethod}
                    onChange={setReturnRefundMethod}
                    options={[
                      { value: "CASH", label: "Cash Refund" },
                      { value: "STORE_CREDIT", label: "Store Credit" },
                      { value: "BANK_TRANSFER", label: "Bank Transfer" },
                    ]}
                  />
                </div>
                <Button
                  type="primary"
                  loading={actionLoading}
                  onClick={handleProcessReturn}
                  className="w-full h-11 rounded-[10px] font-bold text-xs uppercase !bg-amber-600 hover:!bg-amber-700 text-white border-none font-mono"
                >
                  Confirm Return & Issue Credit Note
                </Button>
              </div>
            )}

            {receiptMode === "void" && (
              <div className="w-full max-w-lg border border-rose-200 bg-rose-50/40 rounded-2xl p-5 space-y-4">
                <Alert
                  type="error"
                  showIcon
                  message="Same-Day Manager Void"
                  description="Voiding restores all items to inventory and issues a Credit Note. Only permitted on the same business day (Manager/Admin role required)."
                />
                <Select
                  value={voidReason}
                  onChange={setVoidReason}
                  className="w-full"
                  options={[
                    { value: "CASHIER_ERROR", label: "Cashier Entry Mistake" },
                    { value: "CUSTOMER_REQUEST", label: "Customer Cancelled Immediately" },
                    { value: "PAYMENT_ISSUE", label: "Payment Terminal Issue" },
                  ]}
                />
                <Select
                  value={voidRefundMethod}
                  onChange={setVoidRefundMethod}
                  className="w-full"
                  options={[
                    { value: "CASH", label: "Cash Refund" },
                    { value: "BANK_TRANSFER", label: "Bank Transfer" },
                    { value: "CARD_IPG", label: "Card Reversal" },
                  ]}
                />
                <Button
                  danger
                  type="primary"
                  loading={actionLoading}
                  onClick={handleVoidOrder}
                  className="w-full h-11 rounded-[10px] font-bold text-xs uppercase font-mono"
                >
                  Confirm Same-Day Void
                </Button>
              </div>
            )}

            {desktopMode && receiptMode === "physical" && invoiceUrl && (
              <div className="w-full h-[400px] border border-card-border bg-surface flex items-center justify-center relative rounded-2xl overflow-hidden">
                <iframe
                  src={invoiceUrl}
                  width="100%"
                  height="100%"
                  style={{ border: "none" }}
                  title="Invoice Preview"
                />
              </div>
            )}

            {receiptMode === "ebill" && (
              <div className="w-full flex flex-col gap-4 items-center max-w-sm mt-6 border-2 border-card-border p-6 rounded-2xl bg-card shadow-xs">
                <div className="w-14 h-14 rounded-xl bg-panel flex items-center justify-center text-brand mb-1">
                  <IconSend size={28} />
                </div>
                <div className="w-full">
                  <p className="text-[11px] font-bold uppercase tracking-[0.15em] text-text-muted mb-2 font-mono">
                    Customer Phone Number
                  </p>
                  <Input
                    placeholder="e.g. 077..."
                    value={eBillPhone}
                    onChange={(e) => setEBillPhone(e.target.value)}
                    disabled={eBillSent}
                    className="rounded-[10px] h-[46px] font-bold text-base text-center font-mono"
                  />
                </div>
                <Button
                  type="primary"
                  icon={eBillSent ? undefined : <IconSend size={18} />}
                  onClick={handleSendEBill}
                  loading={eBillSending}
                  disabled={eBillSent || !eBillPhone.trim()}
                  className="rounded-[10px] h-[46px] w-full font-bold tracking-widest text-xs uppercase text-white !bg-brand hover:!bg-brand-hover disabled:!bg-panel disabled:!text-text-muted border-none transition-colors font-mono"
                >
                  {eBillSent ? "SMS SENT!" : "DISPATCH RECEIPT"}
                </Button>
                {eBillSent && (
                   <Button 
                    type="link" 
                    onClick={() => {setEBillSent(false); setEBillPhone("");}}
                    className="text-text-sub font-bold text-xs"
                   >
                     Send to another number
                   </Button>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-4 p-3.5 sm:p-6 bg-card max-w-7xl mx-auto w-full">
            {/* Search Bar */}
            <div className="flex flex-col sm:flex-row gap-2">
              <Input
                size="large"
                allowClear
                placeholder="Enter invoice ID (e.g. inv_...)"
                value={searchQuery}
                onChange={(e) => {
                  const val = e.target.value;
                  setSearchQuery(val);
                  if (!val.trim() && searched) {
                    void loadTodayRecentOrders();
                  }
                }}
                onKeyPress={handleKeyPress}
                prefix={<IconSearch size={18} className="text-text-muted" />}
                className="rounded-[10px] font-medium"
              />
              <Button
                type="primary"
                size="large"
                onClick={handleSearch}
                loading={loading}
                className="rounded-[10px] font-bold text-xs uppercase tracking-wider text-white !bg-brand hover:!bg-brand-hover w-full sm:w-auto sm:min-w-[100px] font-mono"
              >
                Search
              </Button>
            </div>

            {/* Section Header */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-text-main font-mono">
                  {searched ? "Search Results" : "Today's Recent Orders"}
                </span>
                {!searched && (
                  <Tag color="green" className="m-0 font-mono text-[10px]">
                    Latest {invoices.length} / 10
                  </Tag>
                )}
              </div>
              {searched ? (
                <Button
                  size="small"
                  onClick={() => {
                    setSearchQuery("");
                    void loadTodayRecentOrders();
                  }}
                  className="font-mono text-[11px] font-bold"
                >
                  Show Today&apos;s Recent
                </Button>
              ) : (
                <Button
                  size="small"
                  icon={<IconRefresh size={14} />}
                  loading={loading}
                  onClick={() => void loadTodayRecentOrders()}
                  className="font-mono text-[11px] font-bold"
                >
                  Refresh
                </Button>
              )}
            </div>

            {/* Results */}
            {loading ? (
              <div className="flex justify-center py-8">
                <Spin size="large" />
              </div>
            ) : invoices.length === 0 ? (
              <div className="flex justify-center py-8">
                <p className="text-text-muted font-mono text-xs uppercase">
                  {searched ? "No invoices found" : "No orders placed today yet"}
                </p>
              </div>
            ) : invoices.length > 0 ? (
              <>
                <div className="hidden sm:block">
                  <Table
                    dataSource={invoices}
                    columns={columns}
                    rowKey="orderId"
                    size="small"
                    pagination={false}
                    scroll={{ x: 520 }}
                  />
                </div>
                <div className="sm:hidden space-y-2.5">
                  {invoices.map((record: any) => (
                    <div
                      key={record.orderId}
                      className="bg-card border border-card-border rounded-2xl p-3.5 shadow-xs space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-bold text-xs text-text-main">
                          #{record.orderId}
                        </span>
                        <Tag color={statusTagColor(record.status)} className="m-0">
                          {record.status}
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
                        icon={<IconEye size={14} />}
                        onClick={() => handleViewInvoice(record)}
                        className="w-full h-9 rounded-[10px] font-bold text-xs !bg-brand hover:!bg-brand-hover text-white border-none"
                      >
                        Open Invoice
                      </Button>
                    </div>
                  ))}
                </div>
              </>
            ) : null}
          </div>
        )}
      </div>
    </Modal>
  );
}
