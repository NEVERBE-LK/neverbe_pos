import React, { useState, useEffect } from "react";
import { Modal, Input, Button, Table, Spin, Tag, Select, InputNumber, Segmented, Alert } from "antd";
import {
  IconSearch,
  IconX,
  IconEye,
  IconPrinter,
  IconArrowLeft,
  IconSend,
  IconRotate,
  IconCircleX,
} from "@tabler/icons-react";
import toast from "react-hot-toast";
import api from "@/lib/api";
import { pdf } from "@react-pdf/renderer";
import POSInvoicePDF from "./POSInvoicePDF";
import { Order } from "@/model/Order";

import { formatSLDateOnly } from "../utils/date";

interface POSInvoiceDialogProps {
  open: boolean;
  onClose: () => void;
}

export default function POSInvoiceDialog({
  open,
  onClose,
}: POSInvoiceDialogProps) {
  const [searchQuery, setSearchQuery] = useState("");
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

  const handleSearch = async () => {
    if (!searchQuery.trim()) return;

    setLoading(true);
    setSearched(true);
    setInvoiceUrl(null);
    try {
      if (navigator.onLine) {
        const { data } = await api.get(`/api/v1/pos/orders/${searchQuery}`);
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
        const matching = queue.filter((o: any) => o.orderId.toLowerCase().includes(searchQuery.toLowerCase()));
        setInvoices(matching);
      }
    } catch (error) {
      console.error("Failed to search invoices:", error);
      const queueStr = localStorage.getItem("neverbePOSOfflineQueue");
      const queue = queueStr ? JSON.parse(queueStr) : [];
      const matching = queue.filter((o: any) => o.orderId.toLowerCase().includes(searchQuery.toLowerCase()));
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
      const blob = await pdf(<POSInvoicePDF order={selectedOrder} />).toBlob();
      const url = URL.createObjectURL(blob);
      setInvoiceUrl(url);
      setReceiptMode("physical");
    } catch (err) {
      console.error("Failed to generate PDF", err);
      toast.error("Failed to generate invoice PDF");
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
      title: "Date",
      dataIndex: "createdAt",
      key: "createdAt",
      render: (date: string) => formatSLDateOnly(date),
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
          className="text-green-600 hover:text-green-800 transition-all"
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
    
    if (receiptMode === "physical" && invoiceUrl) {
      footerButtons.push(
        <Button
          key="print"
          type="primary"
          onClick={handlePrint}
          icon={<IconPrinter size={18} />}
          className="h-10 px-6 rounded-[10px] font-bold text-xs uppercase tracking-wider shadow-sm text-white !bg-[#183d2b] hover:!bg-[#112c1f]"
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
        className="h-10 px-6 rounded-xl font-bold text-xs uppercase tracking-wider text-neutral-600 hover:bg-neutral-100"
      >
        Back to Search
      </Button>
    );
  } else {
    footerButtons.push(
      <Button
        key="close-modal"
        onClick={handleClose}
        className="h-10 px-6 rounded-xl font-bold text-xs uppercase tracking-wider text-neutral-600 hover:bg-neutral-100"
      >
        Close
      </Button>
    );
  }

  return (
    <Modal
      open={open}
      onCancel={handleClose}
      width={selectedOrder ? "min(960px, calc(100vw - 16px))" : "min(1120px, calc(100vw - 16px))"}
      footer={
        <div className="flex flex-wrap justify-end gap-2 p-3 sm:p-4 border-t border-neutral-100 bg-neutral-50/50 shrink-0">
          {footerButtons}
        </div>
      }
      closeIcon={null}
      centered
      styles={{ body: { padding: 0 } }}
      className="pos-modal"
    >
      {/* Header */}
      <div className="flex justify-between items-center gap-3 px-4 py-3.5 sm:px-6 sm:py-5 border-b border-neutral-800 bg-neutral-900 text-white shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          {selectedOrder && receiptMode !== "choice" && (
            <button
              type="button"
              onClick={() => {
                setReceiptMode("choice");
                setInvoiceUrl(null);
              }}
              className="text-neutral-400 hover:text-white mr-1 transition-all border-none bg-transparent cursor-pointer shrink-0"
            >
              <IconArrowLeft size={20} />
            </button>
          )}
          <div className="min-w-0">
            <span className="text-[10px] font-black uppercase tracking-[0.2em] text-neutral-400 block mb-0.5 truncate">
              ORDER REPRINT &amp; ARCHIVE
            </span>
            <h2 className="text-base sm:text-xl font-black text-white tracking-tight leading-tight m-0 truncate">
              {selectedOrder ? "Receipt Dispatch" : "Search Invoices"}
            </h2>
          </div>
        </div>
        <button
          type="button"
          onClick={handleClose}
          className="flex items-center justify-center w-8 h-8 rounded-full text-neutral-400 hover:text-white hover:bg-neutral-800 transition-all cursor-pointer shrink-0 border-none bg-transparent"
        >
          <IconX size={20} />
        </button>
      </div>

      {/* Content With Internal Scroll */}
      <div className="p-0 max-h-[76dvh] min-h-0 sm:min-h-[420px] overflow-y-auto bg-neutral-50/30">
        {selectedOrder ? (
          <div className="flex flex-col items-center p-3.5 sm:p-6 bg-white min-h-0 sm:min-h-[420px]">
            <div className="text-center w-full bg-neutral-950 text-white border border-neutral-800 rounded-2xl p-4 sm:p-6 mb-4 sm:mb-6">
              <span className="text-[10px] font-black uppercase tracking-[0.2em] text-neutral-400 block mb-1">
                ARCHIVED TRANSACTION
              </span>
              <h3 className="text-white font-black text-lg sm:text-2xl tracking-tight mb-1 break-all">
                Invoice #{selectedOrder.orderId?.toUpperCase()}
              </h3>
              <p className="text-neutral-400 text-xs font-semibold uppercase tracking-wider">
                Status: {selectedOrder.status} ({selectedOrder.paymentStatus}) • Net: Rs.{" "}
                {(selectedOrder.netTotal ?? selectedOrder.total ?? 0).toLocaleString()}
              </p>
              {((selectedOrder.creditNotes && selectedOrder.creditNotes.length > 0) ||
                (selectedOrder.exchanges && selectedOrder.exchanges.length > 0)) && (
                <div className="mt-2 flex flex-wrap justify-center gap-1.5">
                  {(selectedOrder.exchanges || []).map((ex: any) => (
                    <Tag key={ex.id} color="blue" className="font-mono text-[10px]">
                      Exchange {ex.id}
                    </Tag>
                  ))}
                  {(selectedOrder.creditNotes || []).map((cn: any) => (
                    <Tag key={cn.id} color="purple" className="font-mono text-[10px]">
                      Credit Note {cn.id}: Rs. {cn.amount?.toLocaleString()} ({cn.refundMethod})
                    </Tag>
                  ))}
                </div>
              )}
            </div>

            {receiptMode === "choice" && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full max-w-2xl px-0 sm:px-4 py-2 sm:py-4">
                <button
                  type="button"
                  onClick={generatePhysicalBill}
                  className="group flex flex-col items-center justify-center p-4 sm:p-5 rounded-2xl border-2 border-[#e3dfd5] bg-white hover:border-[#183d2b] hover:shadow-lg transition-all duration-200 w-full gap-2.5 cursor-pointer"
                >
                  <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl bg-[#f4f3ef] flex items-center justify-center text-[#111210] group-hover:bg-[#183d2b] group-hover:text-white transition-colors">
                    <IconPrinter size={26} />
                  </div>
                  <div className="flex flex-col items-center">
                    <span className="font-black text-xs text-neutral-900 uppercase">PRINT THERMAL</span>
                    <span className="text-[10px] font-bold uppercase text-neutral-400 mt-0.5">Receipt Printer</span>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setReceiptMode("ebill")}
                  className="group flex flex-col items-center justify-center p-4 sm:p-5 rounded-2xl border-2 border-[#e3dfd5] bg-white hover:border-[#183d2b] hover:shadow-lg transition-all duration-200 w-full gap-2.5 cursor-pointer"
                >
                  <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl bg-[#f4f3ef] flex items-center justify-center text-[#111210] group-hover:bg-[#183d2b] group-hover:text-white transition-colors">
                    <IconSend size={26} />
                  </div>
                  <div className="flex flex-col items-center">
                    <span className="font-black text-xs text-neutral-900 uppercase">SEND eBILL SMS</span>
                    <span className="text-[10px] font-bold uppercase text-neutral-400 mt-0.5">Digital Receipt</span>
                  </div>
                </button>

                {selectedOrder.allowedActions?.includes("return") && (
                  <button
                    type="button"
                    onClick={() => setReceiptMode("return")}
                    className="group flex flex-col items-center justify-center p-4 sm:p-5 rounded-2xl border-2 border-amber-200 bg-amber-50/40 hover:border-amber-600 hover:shadow-xl transition-all duration-300 w-full gap-2.5 cursor-pointer"
                  >
                    <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl bg-amber-100 flex items-center justify-center text-amber-700 group-hover:bg-amber-600 group-hover:text-white transition-all">
                      <IconRotate size={26} />
                    </div>
                    <div className="flex flex-col items-center">
                      <span className="font-black text-xs text-amber-900 uppercase">RETURN / CREDIT</span>
                      <span className="text-[10px] font-bold uppercase text-amber-600 mt-0.5">Issue Credit Note</span>
                    </div>
                  </button>
                )}

                {selectedOrder.allowedActions?.includes("void") && (
                  <button
                    type="button"
                    onClick={() => setReceiptMode("void")}
                    className="group flex flex-col items-center justify-center p-4 sm:p-5 rounded-2xl border-2 border-rose-200 bg-rose-50/40 hover:border-rose-600 hover:shadow-xl transition-all duration-300 w-full gap-2.5 cursor-pointer"
                  >
                    <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl bg-rose-100 flex items-center justify-center text-rose-700 group-hover:bg-rose-600 group-hover:text-white transition-all">
                      <IconCircleX size={26} />
                    </div>
                    <div className="flex flex-col items-center">
                      <span className="font-black text-xs text-rose-900 uppercase">SAME-DAY VOID</span>
                      <span className="text-[10px] font-bold uppercase text-rose-600 mt-0.5">Manager Void</span>
                    </div>
                  </button>
                )}
              </div>
            )}

            {receiptMode === "return" && (
              <div className="w-full max-w-2xl border border-neutral-200 rounded-2xl p-3.5 sm:p-5 space-y-4">
                <h4 className="font-black text-sm uppercase">Process POS Return &amp; Credit Note</h4>
                <div className="divide-y divide-neutral-100 border border-neutral-200 rounded-xl">
                  {returnItemsState.map((it, idx) => (
                    <div key={`${it.itemId}-${it.size}-${idx}`} className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <div className="font-bold break-words">{it.name}</div>
                        <div className="text-neutral-500">Size: {it.size} • Max: {it.maxQty}</div>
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
                  className="w-full h-11 rounded-xl font-black text-xs uppercase !bg-amber-600 text-white border-none"
                >
                  Confirm Return & Issue Credit Note
                </Button>
              </div>
            )}

            {receiptMode === "void" && (
              <div className="w-full max-w-lg border border-rose-200 bg-rose-50/30 rounded-2xl p-5 space-y-4">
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
                  className="w-full h-11 rounded-xl font-black text-xs uppercase"
                >
                  Confirm Same-Day Void
                </Button>
              </div>
            )}

            {receiptMode === "physical" && invoiceUrl && (
              <div className="w-full h-[400px] border border-neutral-200 bg-neutral-100 flex items-center justify-center relative rounded-2xl overflow-hidden">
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
              <div className="w-full flex flex-col gap-4 items-center max-w-sm mt-6 border-2 border-neutral-200 p-6 rounded-2xl bg-white shadow-sm">
                <div className="w-14 h-14 rounded-xl bg-neutral-100 flex items-center justify-center text-neutral-900 mb-1">
                  <IconSend size={28} />
                </div>
                <div className="w-full">
                  <p className="text-[11px] font-black uppercase tracking-[0.15em] text-neutral-500 mb-2">
                    Customer Phone Number
                  </p>
                  <Input
                    placeholder="e.g. 077..."
                    value={eBillPhone}
                    onChange={(e) => setEBillPhone(e.target.value)}
                    disabled={eBillSent}
                    className="rounded-xl h-[46px] font-bold text-base text-center"
                  />
                </div>
                <Button
                  type="primary"
                  icon={eBillSent ? undefined : <IconSend size={18} />}
                  onClick={handleSendEBill}
                  loading={eBillSending}
                  disabled={eBillSent || !eBillPhone.trim()}
                  className="rounded-[10px] h-[46px] w-full shadow-sm font-bold tracking-wider text-xs uppercase text-white !bg-[#183d2b] hover:!bg-[#112c1f] disabled:!bg-neutral-300 border-none transition-colors"
                >
                  {eBillSent ? "SMS SENT!" : "DISPATCH RECEIPT"}
                </Button>
                {eBillSent && (
                   <Button 
                    type="link" 
                    onClick={() => {setEBillSent(false); setEBillPhone("");}}
                    className="text-neutral-500 font-bold text-xs"
                   >
                     Send to another number
                   </Button>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-4 p-3.5 sm:p-6">
            {/* Search Bar */}
            <div className="flex flex-col sm:flex-row gap-2">
              <Input
                size="large"
                placeholder="Enter invoice ID (e.g. inv_...)"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyPress={handleKeyPress}
                prefix={<IconSearch size={18} className="text-neutral-400" />}
                className="rounded-xl font-medium"
              />
              <Button
                type="primary"
                size="large"
                onClick={handleSearch}
                loading={loading}
                className="rounded-[10px] font-bold text-xs uppercase tracking-wider shadow-sm text-white !bg-[#183d2b] hover:!bg-[#112c1f] w-full sm:w-auto sm:min-w-[100px]"
              >
                Search
              </Button>
            </div>

            {/* Results */}
            {loading ? (
              <div className="flex justify-center py-8">
                <Spin size="large" />
              </div>
            ) : searched && invoices.length === 0 ? (
              <div className="flex justify-center py-8">
                <p className="text-gray-500">No invoices found</p>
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
                      className="bg-white border border-neutral-200 rounded-2xl p-3.5 shadow-xs space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-black text-xs text-neutral-900">
                          #{record.orderId}
                        </span>
                        <Tag color={statusTagColor(record.status)} className="m-0">
                          {record.status}
                        </Tag>
                      </div>
                      <div className="flex items-center justify-between text-xs text-neutral-500 font-mono">
                        <span>
                          {formatSLDateOnly(record.createdAt)} • {record.items?.length || 0} items
                        </span>
                        <span className="font-black text-neutral-900">
                          Rs. {record.total?.toLocaleString()}
                        </span>
                      </div>
                      <Button
                        type="primary"
                        size="small"
                        icon={<IconEye size={14} />}
                        onClick={() => handleViewInvoice(record)}
                        className="w-full h-9 rounded-[10px] font-bold text-xs !bg-[#183d2b] hover:!bg-[#112c1f] text-white border-none"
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
