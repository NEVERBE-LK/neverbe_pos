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
import { formatSLDate } from "../utils/date";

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
      const params: any = {
        size: 50,
        from: "Website",
      };
      if (activeTab === "Payment Pending") {
        params.payment = "Pending";
      } else if (activeTab !== "ALL") {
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
        return fromSource === "website" || fromSource === "online";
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
      case "payment pending":
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-orange-500/10 text-orange-600 border border-orange-500/20 whitespace-nowrap">
            <span className="w-1.5 h-1.5 rounded-full bg-orange-500 shrink-0" />
            Pay Pending
          </span>
        );
      case "completed":
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-neutral-900 text-white whitespace-nowrap">
            <span className="w-1.5 h-1.5 rounded-full bg-neutral-400 shrink-0" />
            Completed
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-neutral-100 text-neutral-600 border border-neutral-200 whitespace-nowrap">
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
      <div className="flex justify-between items-center gap-3 px-4 py-3.5 sm:px-6 sm:py-5 border-b border-neutral-800 bg-neutral-900 text-white shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-neutral-800 flex items-center justify-center text-white shrink-0">
            <IconTruck size={20} />
          </div>
          <div className="min-w-0">
            <span className="text-[10px] font-black uppercase tracking-[0.2em] text-neutral-400 block truncate">
              ORDER FULFILLMENT
            </span>
            <h2 className="text-base sm:text-xl font-black text-white tracking-tight leading-tight m-0 truncate">
              Orders Processing
            </h2>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close orders"
          className="flex items-center justify-center w-8 h-8 rounded-xl text-neutral-400 hover:text-white hover:bg-neutral-800 transition-all cursor-pointer shrink-0 border-none bg-transparent"
        >
          <IconX size={20} />
        </button>
      </div>

      {/* Main Content Layout: Mobile Master-Detail Switcher (< lg) + Side-by-Side (lg+) */}
      <div className="flex flex-col lg:flex-row h-[80dvh] max-h-[740px] bg-neutral-50/50 overflow-hidden">
        {/* Left Column: Orders List */}
        <div
          className={`${
            selectedOrder ? "hidden lg:flex" : "flex"
          } w-full lg:w-[400px] shrink-0 flex-col border-r border-neutral-200/80 overflow-hidden bg-white h-full`}
        >
          {/* Status Tabs & Search */}
          <div className="p-3 sm:p-4 border-b border-neutral-200/80 space-y-2.5 sm:space-y-3">
            <div className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-hide">
              {["Processing", "Pending", "Shipped", "Payment Pending", "Completed", "ALL"].map(
                (tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setActiveTab(tab)}
                    className={`px-2.5 py-1.5 rounded-[10px] font-bold text-[10px] uppercase tracking-wider transition-colors whitespace-nowrap cursor-pointer border-none ${
                      activeTab === tab
                        ? "bg-[#183d2b] text-white shadow-xs"
                        : "bg-[#f4f3ef] text-[#525049] hover:bg-[#eae7df] hover:text-[#111210]"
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
              prefix={<IconSearch size={15} className="text-neutral-400 mr-1" />}
              className="rounded-[10px] h-10 font-medium text-xs bg-[#f7f6f2] border-[#e3dfd5] focus:bg-white focus:border-[#183d2b]"
              allowClear
            />
          </div>

          {/* Orders Feed */}
          <div className="flex-1 overflow-y-auto divide-y divide-neutral-100">
            {loading ? (
              <div className="flex justify-center items-center h-64">
                <Spin size="large" />
              </div>
            ) : filteredOrders.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-64 text-center px-4">
                <IconPackage size={40} className="text-neutral-300 mb-2" />
                <p className="font-black text-xs uppercase tracking-wider text-neutral-700 m-0">
                  No Orders Found
                </p>
                <p className="text-[11px] text-neutral-400 mt-1 m-0">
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
                    className={`p-3 sm:p-4 cursor-pointer transition-all duration-150 flex flex-col gap-2 hover:bg-neutral-50 ${
                      isSelected ? "bg-[#183d2b]/5 border-l-4 border-l-[#183d2b]" : ""
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-mono font-black text-xs text-neutral-950 truncate">
                          #{order.orderId?.toUpperCase()}
                        </span>
                        <span className="text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-neutral-200 text-neutral-700 shrink-0">
                          {order.from || "Website"}
                        </span>
                      </div>
                      {getStatusBadge(order.status)}
                    </div>

                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-1.5 text-neutral-600 font-medium min-w-0">
                        <IconUser size={14} className="text-neutral-400 shrink-0" />
                        <span className="truncate">{order.customer?.name || "Customer"}</span>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="font-black text-neutral-900 font-mono">
                          Rs. {order.total?.toLocaleString()}
                        </span>
                        {isCOD && order.deliveryFeePrepaid && (
                          <div className="text-[10px] font-bold text-amber-700 font-mono">
                            COD Due: Rs. {codBalance.toLocaleString()}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[10px] text-neutral-400 font-bold uppercase tracking-wider">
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
          } flex-1 flex-col overflow-hidden bg-neutral-50/40 h-full min-w-0`}
        >
          {selectedOrder ? (
            <>
              {/* Mobile Back Bar (< lg) */}
              <div className="lg:hidden px-3.5 py-2.5 bg-white border-b border-neutral-200 flex items-center justify-between gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setSelectedOrder(null)}
                  className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-neutral-800 bg-neutral-100 hover:bg-neutral-200 px-3 py-1.5 rounded-xl border-none cursor-pointer font-mono"
                >
                  <IconArrowLeft size={14} />
                  Back to Orders
                </button>
                <span className="font-mono font-black text-xs text-neutral-500">
                  #{selectedOrder.orderId?.toUpperCase()}
                </span>
              </div>

              <div className="flex-1 flex flex-col h-full overflow-y-auto p-3.5 sm:p-6 space-y-4 sm:space-y-5">
                {/* Order Header Card */}
                <div className="bg-white p-3.5 sm:p-5 rounded-2xl border border-neutral-200/80 shadow-xs space-y-3">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <div className="min-w-0">
                      <span className="text-[10px] font-black uppercase tracking-[0.2em] text-neutral-400 block">
                        ORDER DETAILS
                      </span>
                      <h3 className="text-lg sm:text-xl font-black text-neutral-950 tracking-tight font-mono m-0 break-all">
                        #{selectedOrder.orderId?.toUpperCase()}
                      </h3>
                    </div>
                    {getStatusBadge(selectedOrder.status)}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4 pt-3 border-t border-neutral-100 text-xs">
                    <div className="min-w-0">
                      <span className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider block">
                        Customer
                      </span>
                      <p className="font-bold text-neutral-900 truncate m-0">
                        {selectedOrder.customer?.name || "Guest"}
                      </p>
                      <p className="text-neutral-500 font-mono text-[11px] m-0">
                        {selectedOrder.customer?.phone || "No phone"}
                      </p>
                    </div>
                    <div className="min-w-0">
                      <span className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider block">
                        Delivery Location
                      </span>
                      <p className="font-bold text-neutral-900 truncate m-0">
                        {selectedOrder.deliveryAddress?.city || "Standard Delivery"}
                      </p>
                      <p className="text-neutral-500 text-[11px] truncate m-0">
                        {selectedOrder.deliveryAddress?.address || "Website Delivery"}
                      </p>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider block">
                        Payment
                      </span>
                      <p className="font-bold text-neutral-900 m-0">
                        {selectedOrder.paymentMethod?.toUpperCase() || "COD"}
                      </p>
                      <span
                        className={`text-[10px] font-black uppercase inline-block mt-0.5 px-2 py-0.5 rounded ${
                          selectedOrder.paymentStatus?.toLowerCase() === "paid"
                            ? "bg-neutral-900 text-white"
                            : "bg-amber-50 text-amber-700"
                        }`}
                      >
                        {selectedOrder.paymentStatus || "Pending"}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider block">
                        Date &amp; Source
                      </span>
                      <p className="font-bold text-neutral-900 m-0">
                        {formatSLDate(selectedOrder.createdAt) || "Recently"}
                      </p>
                      <span className="text-[10px] font-mono text-neutral-400 uppercase">
                        {selectedOrder.from || "Website"}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Items Card */}
                <div className="bg-white p-3.5 sm:p-5 rounded-2xl border border-neutral-200/80 shadow-xs space-y-3">
                  <span className="text-[10px] font-black uppercase tracking-[0.2em] text-neutral-400 block">
                    ORDER ITEMS ({selectedOrder.items?.length || 0})
                  </span>
                  <div className="divide-y divide-neutral-100 max-h-60 overflow-y-auto pr-1">
                    {selectedOrder.items?.map((item, idx) => (
                      <div
                        key={idx}
                        className="py-2.5 flex items-center justify-between gap-2.5 text-xs"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-neutral-100 flex items-center justify-center font-black text-xs text-neutral-700 shrink-0 border border-neutral-200">
                            {item.quantity}x
                          </div>
                          <div className="min-w-0">
                            <p className="font-bold text-neutral-900 leading-tight m-0 break-words">
                              {item.name}
                            </p>
                            <p className="text-[10px] text-neutral-400 uppercase font-semibold m-0">
                              {item.variantName || item.size || "Standard"} • Size {item.size || "-"}
                            </p>
                          </div>
                        </div>
                        <span className="font-mono font-bold text-neutral-900 shrink-0">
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
                      <div className="pt-3 border-t-2 border-neutral-900 space-y-1.5">
                        <div className="flex justify-between items-baseline gap-2">
                          <span className="font-black text-xs uppercase tracking-wider text-neutral-900">
                            Total Order Amount
                          </span>
                          <span className="font-black text-lg sm:text-xl text-neutral-950 font-mono">
                            Rs. {selectedOrder.total?.toLocaleString()}
                          </span>
                        </div>
                        {isFeePrepaid && (
                          <>
                            <div className="flex justify-between items-center text-xs font-bold text-emerald-600">
                              <span>Prepaid Delivery Fee (Online)</span>
                              <span className="font-mono">- Rs. {shippingFee.toLocaleString()}</span>
                            </div>
                            <div className="flex justify-between items-baseline pt-1.5 border-t border-dashed border-neutral-200">
                              <span className="font-black text-xs uppercase tracking-wider text-amber-700">
                                COD Balance to Collect
                              </span>
                              <span className="font-black text-base sm:text-lg text-amber-700 font-mono">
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
                <div className="bg-white p-3.5 sm:p-5 rounded-2xl border border-neutral-200/80 shadow-xs space-y-3.5">
                  <span className="text-[10px] font-black uppercase tracking-[0.2em] text-neutral-400 block">
                    FULFILLMENT CONTROLS
                  </span>

                  {selectedOrder.status?.toLowerCase() === "completed" ? (
                    <div className="p-3.5 sm:p-4 rounded-xl bg-neutral-100/90 border border-neutral-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-lg bg-neutral-950 text-white flex items-center justify-center shrink-0">
                          <IconCheck size={18} />
                        </div>
                        <div>
                          <p className="text-xs font-black text-neutral-900 m-0">
                            Order Completed &amp; Fulfilled
                          </p>
                          <p className="text-[11px] text-neutral-500 m-0 font-mono mt-0.5">
                            {selectedOrder.courier || "Courier"}{" "}
                            {selectedOrder.trackingNumber
                              ? `• Ref: ${selectedOrder.trackingNumber}`
                              : ""}
                          </p>
                        </div>
                      </div>
                      <Button
                        onClick={() => handlePrintSlip(selectedOrder)}
                        icon={<IconPrinter size={16} />}
                        className="h-10 px-4 rounded-xl font-bold text-xs uppercase tracking-wider text-neutral-800 bg-white hover:bg-neutral-100 border-neutral-300 shadow-2xs w-full sm:w-auto"
                      >
                        Print Slip
                      </Button>
                    </div>
                  ) : (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                          <label className="text-[10px] font-black uppercase tracking-wider text-neutral-500 block">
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
                          <label className="text-[10px] font-black uppercase tracking-wider text-neutral-500 block">
                            Courier Tracking Reference <span className="text-red-500">*</span>
                          </label>
                          <Input
                            placeholder="e.g. DMX-984321..."
                            value={trackingNumber}
                            onChange={(e) => setTrackingNumber(e.target.value)}
                            className="rounded-xl h-11 font-mono font-bold text-xs"
                          />
                        </div>
                      </div>

                      <div className="flex flex-col sm:flex-row flex-wrap gap-2.5 pt-1">
                        {selectedOrder.status?.toLowerCase() === "pending" && (
                          <Button
                            type="primary"
                            loading={processingId === selectedOrder.orderId}
                            onClick={() => handleConfirmOrder(selectedOrder)}
                            icon={<IconCheck size={18} />}
                            className="w-full sm:flex-1 h-11 sm:h-12 rounded-xl font-black text-xs uppercase tracking-widest text-white !bg-blue-600 hover:!bg-blue-700 border-none shadow-md flex items-center justify-center gap-2"
                          >
                            CONFIRM ORDER
                          </Button>
                        )}
                        {selectedOrder.status?.toLowerCase() === "processing" && (
                          <Button
                            type="primary"
                            loading={processingId === selectedOrder.orderId}
                            onClick={() => handleProcessOrder(selectedOrder)}
                            icon={<IconTruck size={18} />}
                            className="w-full sm:flex-1 h-11 sm:h-12 rounded-[10px] font-bold text-xs uppercase tracking-wider text-white !bg-[#183d2b] hover:!bg-[#112c1f] border-none shadow-sm flex items-center justify-center gap-2"
                          >
                            DISPATCH &amp; MARK SHIPPED
                          </Button>
                        )}
                        <Button
                          onClick={() => handlePrintSlip(selectedOrder)}
                          icon={<IconPrinter size={18} />}
                          className="w-full sm:w-auto h-11 sm:h-12 px-5 rounded-xl font-bold text-xs uppercase tracking-wider text-neutral-700 hover:bg-neutral-100 border-neutral-300 flex items-center justify-center gap-1.5"
                        >
                          Print Slip
                        </Button>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-neutral-400">
              <IconTruck size={48} className="text-neutral-300 mb-3" />
              <h4 className="font-black text-sm uppercase tracking-wider text-neutral-800">
                Select an Order
              </h4>
              <p className="text-xs text-neutral-400 max-w-xs mt-1">
                Choose a website order from the left list to review items, process fulfillment, or generate slips.
              </p>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
