import React, { useState, useEffect } from "react";
import { Modal, Input, Button, Spin, Select } from "antd";
import {
  IconSearch,
  IconX,
  IconTruck,
  IconPackage,
  IconPrinter,
  IconCheck,
  IconUser,
  IconArrowLeft,
} from "@tabler/icons-react";
import toast from "react-hot-toast";
import api from "@/lib/api";
import { pdf } from "@react-pdf/renderer";
import POSInvoicePDF from "./POSInvoicePDF";
import { Order } from "@/model/Order";
import {
  formatSLDate,
  getCurrentSLMonthBounds,
  isInCurrentSLMonth,
} from "../utils/date";

interface POSOnlineOrdersDialogProps {
  open: boolean;
  onClose: () => void;
  selectedStockId?: string | null;
  initialOrderId?: string | null;
  onOrderProcessed?: () => void;
}

export default function POSOnlineOrdersDialog({
  open,
  onClose,
  selectedStockId,
  initialOrderId,
  onOrderProcessed,
}: POSOnlineOrdersDialogProps) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<string>("Processing");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [trackingNumber, setTrackingNumber] = useState("");
  const [courier, setCourier] = useState<string>("Domex");

  useEffect(() => {
    if (open) {
      if (initialOrderId) {
        setSearchQuery(initialOrderId);
        setActiveTab("ALL");
      }
      fetchOrders();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, activeTab, selectedStockId, initialOrderId]);

  useEffect(() => {
    if (selectedOrder) {
      setTrackingNumber(selectedOrder.trackingNumber || "");
      setCourier(selectedOrder.courier || "Domex");
    }
  }, [selectedOrder?.orderId]);

  const fetchOrders = async () => {
    setLoading(true);
    try {
      const { startDate, endDate } = getCurrentSLMonthBounds();
      const params: any = {
        size: 50,
        from: "Website",
        startDate,
        endDate,
      };
      if (activeTab !== "ALL") {
        params.status = activeTab;
      }

      let fetchedOrders: Order[] = [];
      try {
        const res = await api.get("/api/v1/erp/orders", { params });
        const list = res.data?.data || res.data?.dataList || res.data || [];
        fetchedOrders = Array.isArray(list) ? list : [];
      } catch {
        try {
          const posRes = await api.get("/api/v1/pos/orders", { params });
          const list = posRes.data?.data || posRes.data || [];
          fetchedOrders = Array.isArray(list) ? list : [];
        } catch (posErr) {
          console.warn("Could not fetch remote orders", posErr);
        }
      }

      const websiteOrders = fetchedOrders.filter((o) => {
        const fromSource = (o.from || "").toLowerCase();
        const isWebsite = fromSource === "website" || fromSource === "online";
        return isWebsite && isInCurrentSLMonth(o.createdAt);
      });

      setOrders(websiteOrders);
    } catch (err: any) {
      console.error("Failed to load orders:", err);
      toast.error("Failed to load orders");
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmOrder = async (order: Order) => {
    setProcessingId(order.orderId);
    try {
      await api.post(`/api/v1/erp/orders/${order.orderId}/confirm`, {
        overrideHighRisk: false,
        sendNotification: true,
      });
      toast.success(`Order #${order.orderId} confirmed for Processing!`);
      fetchOrders();
      onOrderProcessed?.();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "Failed to confirm order");
    } finally {
      setProcessingId(null);
    }
  };

  const handleProcessOrder = async (order: Order) => {
    const tn = trackingNumber.trim() || order.trackingNumber || "";
    if (!tn) {
      toast.error("Waybill / Tracking Number is required to ship an order");
      return;
    }
    setProcessingId(order.orderId);
    try {
      const selectedCourier = courier || order.courier || "Domex";
      await api.post(`/api/v1/erp/orders/${order.orderId}/ship`, {
        courier: selectedCourier,
        trackingNumber: tn,
        sendNotification: true,
      });

      toast.success(`Order #${order.orderId} dispatched & marked Shipped!`);
      if (selectedOrder?.orderId === order.orderId) {
        setSelectedOrder({
          ...selectedOrder,
          status: "Shipped",
          courier: selectedCourier,
          trackingNumber: tn,
        });
      }
      fetchOrders();
      onOrderProcessed?.();
    } catch (err: any) {
      console.error("Process order error:", err);
      toast.error(err.response?.data?.message || "Failed to ship order");
    } finally {
      setProcessingId(null);
    }
  };

  const handlePrintSlip = async (order: Order) => {
    try {
      const blob = await pdf(<POSInvoicePDF order={order} />).toBlob();
      const url = URL.createObjectURL(blob);
      window.open(url, "_blank");
    } catch (err) {
      console.error("PDF generation error:", err);
      toast.error("Failed to generate order slip");
    }
  };

  const filteredOrders = orders.filter((o) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      o.orderId?.toLowerCase().includes(q) ||
      o.customer?.name?.toLowerCase().includes(q) ||
      o.customer?.phone?.includes(q)
    );
  });

  const getStatusBadge = (status: string) => {
    switch (status?.toLowerCase()) {
      case "processing":
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-amber-500/10 text-amber-600 border border-amber-500/20 whitespace-nowrap">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
            Processing
          </span>
        );
      case "shipped":
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider bg-emerald-50 text-emerald-700 border border-emerald-200/70 whitespace-nowrap font-mono">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 shrink-0" />
            Shipped
          </span>
        );
      case "completed":
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider bg-brand text-white whitespace-nowrap font-mono">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-300 shrink-0" />
            Completed
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider bg-panel text-text-sub border border-card-border whitespace-nowrap font-mono">
            {status || "Unknown"}
          </span>
        );
    }
  };

  return (
    <Modal
      open={open}
      onCancel={onClose}
      width="min(1240px, calc(100vw - 16px))"
      footer={null}
      closeIcon={null}
      centered
      styles={{ body: { padding: 0 } }}
      className="pos-modal"
    >
      {/* Header */}
      <div className="flex justify-between items-center gap-3 px-4 py-3.5 sm:px-6 sm:py-5 border-b border-white/15 bg-brand text-[#f7f6f2] shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-[10px] bg-white/12 border border-white/20 flex items-center justify-center text-[#f7f6f2] shrink-0">
            <IconTruck size={20} />
          </div>
          <div className="min-w-0">
            <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-white/75 block truncate font-mono">
              ORDER FULFILLMENT
            </span>
            <h2 className="text-base sm:text-xl font-bold text-[#f7f6f2] tracking-tight leading-tight m-0 truncate font-display">
              Orders Processing
            </h2>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close orders"
          className="flex items-center justify-center w-8 h-8 rounded-[10px] text-white/75 hover:text-white hover:bg-white/12 transition-colors cursor-pointer shrink-0 border-none bg-transparent"
        >
          <IconX size={20} />
        </button>
      </div>

      {/* Main Content Layout */}
      <div className="flex flex-col lg:flex-row h-[80dvh] max-h-[740px] bg-canvas overflow-hidden">
        {/* Left Column: Orders List */}
        <div
          className={`${
            selectedOrder ? "hidden lg:flex" : "flex"
          } w-full lg:w-[400px] shrink-0 flex-col border-r border-card-border overflow-hidden bg-card h-full`}
        >
          {/* Status Tabs & Search */}
          <div className="p-3 sm:p-4 border-b border-card-border space-y-2.5 sm:space-y-3">
            <div className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-hide">
              {["Processing", "Pending", "Shipped", "Completed", "ALL"].map(
                (tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setActiveTab(tab)}
                    className={`px-2.5 py-1.5 rounded-[10px] font-bold text-[10px] uppercase tracking-wider transition-colors whitespace-nowrap cursor-pointer border font-mono ${
                      activeTab === tab
                        ? "bg-brand text-white border-brand shadow-xs"
                        : "bg-surface text-text-sub border-card-border hover:bg-panel hover:text-text-main"
                    }`}
                  >
                    {tab}
                  </button>
                ),
              )}
            </div>

            <Input
              placeholder="Search Order ID, Customer, Phone..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              prefix={<IconSearch size={15} className="text-text-muted mr-1" />}
              className="rounded-[10px] h-10 font-medium text-xs bg-surface border-card-border focus:bg-white focus:border-brand"
              allowClear
            />
          </div>

          {/* Orders Feed */}
          <div className="flex-1 overflow-y-auto divide-y divide-card-border">
            {loading ? (
              <div className="flex justify-center items-center h-64">
                <Spin size="large" />
              </div>
            ) : filteredOrders.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-64 text-center px-4">
                <IconPackage size={40} className="text-border-strong mb-2" />
                <p className="font-bold text-xs uppercase tracking-wider text-text-sub m-0 font-mono">
                  No Orders Found
                </p>
                <p className="text-[11px] text-text-muted mt-1 m-0">
                  There are no orders currently under &apos;{activeTab}&apos;.
                </p>
              </div>
            ) : (
              filteredOrders.map((order) => {
                const isSelected = selectedOrder?.orderId === order.orderId;
                const isCOD =
                  (order.paymentMethod || "").toLowerCase().includes("cod") ||
                  (order.paymentMethod || "").toLowerCase().includes("cash on delivery");
                const codBalance = Math.max(0, (order.total || 0) - (order.shippingFee || 450));

                return (
                  <div
                    key={order.orderId}
                    onClick={() => setSelectedOrder(order)}
                    className={`p-3 sm:p-4 cursor-pointer transition-colors duration-150 flex flex-col gap-2 hover:bg-surface ${
                      isSelected ? "bg-panel/70 border-l-4 border-l-brand" : ""
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-mono font-bold text-xs text-text-main truncate">
                          #{order.orderId?.toUpperCase()}
                        </span>
                        <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-panel text-text-sub shrink-0 font-mono">
                          {order.from || "Website"}
                        </span>
                      </div>
                      {getStatusBadge(order.status)}
                    </div>

                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-1.5 text-text-sub font-medium min-w-0">
                        <IconUser size={14} className="text-text-muted shrink-0" />
                        <span className="truncate">{order.customer?.name || "Customer"}</span>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="font-bold text-text-main font-mono">
                          Rs. {order.total?.toLocaleString()}
                        </span>
                        {isCOD && order.deliveryFeePrepaid && (
                          <div className="text-[10px] font-bold text-amber-800 font-mono">
                            COD Due: Rs. {codBalance.toLocaleString()}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[10px] text-text-muted font-bold uppercase tracking-wider font-mono">
                      <span>{order.items?.length || 0} ITEMS</span>
                      <span>{order.paymentMethod?.toUpperCase() || "COD"}</span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right Column: Order Detail & Actions */}
        <div
          className={`${
            selectedOrder ? "flex" : "hidden lg:flex"
          } flex-1 flex-col overflow-hidden bg-canvas h-full min-w-0`}
        >
          {selectedOrder ? (
            <>
              {/* Mobile Back Bar (< lg) */}
              <div className="lg:hidden px-3.5 py-2.5 bg-card border-b border-card-border flex items-center justify-between gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setSelectedOrder(null)}
                  className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-text-main bg-surface hover:bg-panel px-3 py-1.5 rounded-[10px] border border-card-border cursor-pointer font-mono"
                >
                  <IconArrowLeft size={14} />
                  Back to Orders
                </button>
                <span className="font-mono font-bold text-xs text-text-muted">
                  #{selectedOrder.orderId?.toUpperCase()}
                </span>
              </div>

              <div className="flex-1 flex flex-col h-full overflow-y-auto p-3.5 sm:p-6 space-y-4 sm:space-y-5">
                {/* Order Header Card */}
                <div className="bg-card p-3.5 sm:p-5 rounded-2xl border border-card-border shadow-xs space-y-3">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <div className="min-w-0">
                      <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-text-muted block font-mono">
                        ORDER DETAILS
                      </span>
                      <h3 className="text-lg sm:text-xl font-bold text-text-main tracking-tight font-mono m-0 break-all">
                        #{selectedOrder.orderId?.toUpperCase()}
                      </h3>
                    </div>
                    {getStatusBadge(selectedOrder.status)}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4 pt-3 border-t border-card-border text-xs">
                    <div className="min-w-0">
                      <span className="text-[10px] font-bold text-text-muted uppercase tracking-wider block font-mono">
                        Customer
                      </span>
                      <p className="font-bold text-text-main truncate m-0">
                        {selectedOrder.customer?.name || "Guest"}
                      </p>
                      <p className="text-text-sub font-mono text-[11px] m-0">
                        {selectedOrder.customer?.phone || "No phone"}
                      </p>
                    </div>
                    <div className="min-w-0">
                      <span className="text-[10px] font-bold text-text-muted uppercase tracking-wider block font-mono">
                        Delivery Location
                      </span>
                      <p className="font-bold text-text-main truncate m-0">
                        {selectedOrder.deliveryAddress?.city || "Standard Delivery"}
                      </p>
                      <p className="text-text-sub text-[11px] truncate m-0">
                        {selectedOrder.deliveryAddress?.address || "Website Delivery"}
                      </p>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold text-text-muted uppercase tracking-wider block font-mono">
                        Payment
                      </span>
                      <p className="font-bold text-text-main m-0 font-mono">
                        {selectedOrder.paymentMethod?.toUpperCase() || "COD"}
                      </p>
                      <span
                        className={`text-[10px] font-bold uppercase inline-block mt-0.5 px-2 py-0.5 rounded font-mono ${
                          selectedOrder.paymentStatus?.toLowerCase() === "paid"
                            ? "bg-brand text-white"
                            : "bg-amber-50 text-amber-800 border border-amber-200"
                        }`}
                      >
                        {selectedOrder.paymentStatus || "Pending"}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold text-text-muted uppercase tracking-wider block font-mono">
                        Date &amp; Source
                      </span>
                      <p className="font-bold text-text-main m-0">
                        {formatSLDate(selectedOrder.createdAt) || "Recently"}
                      </p>
                      <span className="text-[10px] font-mono text-text-muted uppercase">
                        {selectedOrder.from || "Website"}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Items Card */}
                <div className="bg-card p-3.5 sm:p-5 rounded-2xl border border-card-border shadow-xs space-y-3">
                  <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-text-muted block font-mono">
                    ORDER ITEMS ({selectedOrder.items?.length || 0})
                  </span>
                  <div className="divide-y divide-card-border max-h-60 overflow-y-auto pr-1">
                    {selectedOrder.items?.map((item, idx) => (
                      <div
                        key={idx}
                        className="py-2.5 flex items-center justify-between gap-2.5 text-xs"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-surface flex items-center justify-center font-bold text-xs text-text-main shrink-0 border border-card-border font-mono">
                            {item.quantity}x
                          </div>
                          <div className="min-w-0">
                            <p className="font-bold text-text-main leading-tight m-0 break-words">
                              {item.name}
                            </p>
                            <p className="text-[10px] text-text-muted uppercase font-semibold m-0 font-mono">
                              {item.variantName || item.size || "Standard"} • Size {item.size || "-"}
                            </p>
                          </div>
                        </div>
                        <span className="font-mono font-bold text-text-main shrink-0">
                          Rs. {(item.price * item.quantity).toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>

                  {(() => {
                    const isCOD =
                      (selectedOrder.paymentMethod || "").toLowerCase().includes("cod") ||
                      (selectedOrder.paymentMethod || "")
                        .toLowerCase()
                        .includes("cash on delivery");
                    const isFeePrepaid = isCOD && !!selectedOrder.deliveryFeePrepaid;
                    const shippingFee = selectedOrder.shippingFee || 450;
                    const codBalance = Math.max(0, (selectedOrder.total || 0) - shippingFee);

                    return (
                      <div className="pt-3 border-t-2 border-text-main space-y-1.5">
                        <div className="flex justify-between items-baseline gap-2">
                          <span className="font-bold text-xs uppercase tracking-wider text-text-main font-mono">
                            Total Order Amount
                          </span>
                          <span className="font-extrabold text-lg sm:text-xl text-text-main font-mono">
                            Rs. {selectedOrder.total?.toLocaleString()}
                          </span>
                        </div>
                        {isFeePrepaid && (
                          <>
                            <div className="flex justify-between items-center text-xs font-bold text-emerald-700">
                              <span>Prepaid Delivery Fee (Online)</span>
                              <span className="font-mono">- Rs. {shippingFee.toLocaleString()}</span>
                            </div>
                            <div className="flex justify-between items-baseline pt-1.5 border-t border-dashed border-border-strong">
                              <span className="font-bold text-xs uppercase tracking-wider text-amber-800 font-mono">
                                COD Balance to Collect
                              </span>
                              <span className="font-bold text-base sm:text-lg text-amber-800 font-mono">
                                Rs. {codBalance.toLocaleString()}
                              </span>
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })()}
                </div>

                {/* Fulfillment Controls */}
                <div className="bg-card p-3.5 sm:p-5 rounded-2xl border border-card-border shadow-xs space-y-3.5">
                  <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-text-muted block font-mono">
                    FULFILLMENT CONTROLS
                  </span>

                  {(() => {
                    const stLower = (selectedOrder.status || "").trim().toLowerCase();
                    const isPendingStage = stLower === "pending";
                    const isProcessingStage = stLower === "processing";

                    if (!isPendingStage && !isProcessingStage) {
                      const stageTitle =
                        stLower === "completed"
                          ? "Order Completed & Fulfilled"
                          : `${selectedOrder.status || "Shipped"} — Read Only`;
                      return (
                        <div className="p-3.5 sm:p-4 rounded-xl bg-surface border border-card-border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                          <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-lg bg-brand text-white flex items-center justify-center shrink-0">
                              <IconCheck size={18} />
                            </div>
                            <div>
                              <p className="text-xs font-bold text-text-main m-0">
                                {stageTitle}
                              </p>
                              <p className="text-[11px] text-text-sub m-0 font-mono mt-0.5">
                                {selectedOrder.courier || "Courier"}
                                {selectedOrder.trackingNumber
                                  ? ` • Ref: ${selectedOrder.trackingNumber}`
                                  : ""}
                              </p>
                            </div>
                          </div>
                          <Button
                            onClick={() => handlePrintSlip(selectedOrder)}
                            icon={<IconPrinter size={16} />}
                            className="h-10 px-4 rounded-[10px] font-bold text-xs uppercase tracking-wider text-text-main bg-card hover:bg-panel border-border-strong w-full sm:w-auto"
                          >
                            Print Slip
                          </Button>
                        </div>
                      );
                    }

                    return (
                      <>
                        {isProcessingStage && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div className="space-y-1.5">
                              <label className="text-[10px] font-bold uppercase tracking-wider text-text-muted block font-mono">
                                Courier Partner
                              </label>
                              <Select
                                value={courier}
                                onChange={(val) => setCourier(val)}
                                className="w-full h-11 text-xs font-bold"
                                options={[
                                  { value: "Domex", label: "Domex Courier" },
                                  { value: "Pronto", label: "Pronto Lanka" },
                                  { value: "Grasshoppers", label: "Grasshoppers" },
                                  { value: "Fulfill", label: "Fulfill.lk" },
                                  { value: "Prompt Express", label: "Prompt Express" },
                                  { value: "Self Delivery", label: "Self Hand Delivery" },
                                  { value: "Other", label: "Other Courier Service" },
                                ]}
                              />
                            </div>

                            <div className="space-y-1.5">
                              <label className="text-[10px] font-bold uppercase tracking-wider text-text-muted block font-mono">
                                Courier Tracking Reference <span className="text-red-600">*</span>
                              </label>
                              <Input
                                placeholder="e.g. DMX-984321..."
                                value={trackingNumber}
                                onChange={(e) => setTrackingNumber(e.target.value)}
                                className="rounded-[10px] h-11 font-mono font-bold text-xs"
                              />
                            </div>
                          </div>
                        )}

                        <div className="flex flex-col sm:flex-row flex-wrap gap-2.5 pt-1">
                          {isPendingStage && (
                            <Button
                              type="primary"
                              loading={processingId === selectedOrder.orderId}
                              onClick={() => handleConfirmOrder(selectedOrder)}
                              icon={<IconCheck size={18} />}
                              className="w-full sm:flex-1 h-11 sm:h-12 rounded-[10px] font-bold text-xs uppercase tracking-widest text-white !bg-brand hover:!bg-brand-hover border-none flex items-center justify-center gap-2 font-mono"
                            >
                              CONFIRM ORDER
                            </Button>
                          )}
                          {isProcessingStage && (
                            <Button
                              type="primary"
                              loading={processingId === selectedOrder.orderId}
                              onClick={() => handleProcessOrder(selectedOrder)}
                              icon={<IconTruck size={18} />}
                              className="w-full sm:flex-1 h-11 sm:h-12 rounded-[10px] font-bold text-xs uppercase tracking-widest text-white !bg-brand hover:!bg-brand-hover border-none flex items-center justify-center gap-2 font-mono"
                            >
                              DISPATCH &amp; MARK SHIPPED
                            </Button>
                          )}
                          <Button
                            onClick={() => handlePrintSlip(selectedOrder)}
                            icon={<IconPrinter size={18} />}
                            className="w-full sm:w-auto h-11 sm:h-12 px-5 rounded-[10px] font-bold text-xs uppercase tracking-wider text-text-sub hover:text-text-main hover:bg-panel border-border-strong flex items-center justify-center gap-1.5"
                          >
                            Print Slip
                          </Button>
                        </div>
                      </>
                    );
                  })()}
                </div>
              </div>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-text-muted">
              <IconTruck size={48} className="text-border-strong mb-3" />
              <h4 className="font-bold text-sm uppercase tracking-wider text-text-main font-display">
                Select an Order
              </h4>
              <p className="text-xs text-text-muted max-w-xs mt-1">
                Choose a website order from the left list to review items, process fulfillment, or generate slips.
              </p>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
