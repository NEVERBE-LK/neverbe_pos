import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { Modal } from "antd";
import { IconX, IconTruck } from "@tabler/icons-react";
import { POS_FULLSCREEN_MODAL_PROPS } from "./fullscreenModalProps";
import toast from "react-hot-toast";
import api from "@/lib/api";
import { pdf } from "@react-pdf/renderer";
import POSInvoicePDF from "./POSInvoicePDF";
import type { Order } from "@/model/Order";
import { isTauriApp, printInvoiceDirect } from "@/lib/printer";
import {
  getCurrentSLDateString,
  getCurrentSLMonthBounds,
  isInCurrentSLMonth,
  clampDateToCurrentSLMonth,
  parseSLDate,
} from "../utils/date";
import { STATUS_FILTER_OPTIONS } from "./online-orders/orderUtils";
import { OnlineOrderListView } from "./online-orders/OnlineOrderListView";
import { OnlineOrderDetailView } from "./online-orders/OnlineOrderDetailView";

interface POSOnlineOrdersDialogProps {
  open: boolean;
  onClose: () => void;
  selectedStockId?: string | null;
  initialOrderId?: string | null;
  onOrderProcessed?: () => void;
}

interface OrderQueryOpts {
  status: string;
  dateRange: [string, string];
  search: string;
}

const slDayKeyFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Colombo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function isWebsiteOrderInCurrentMonth(order: Order): boolean {
  const fromSource = (order.from || "").trim().toLowerCase();
  const isWebsite = fromSource === "website" || fromSource === "online";
  return isWebsite && isInCurrentSLMonth(order.createdAt);
}

function getOrderSLDayKey(order: Order): string {
  const d = parseSLDate(order.createdAt);
  if (isNaN(d.getTime())) return "";
  const parts = slDayKeyFormatter.formatToParts(d);
  const year = parts.find((p) => p.type === "year")?.value || "";
  const month = parts.find((p) => p.type === "month")?.value || "";
  const day = parts.find((p) => p.type === "day")?.value || "";
  return `${year}-${month}-${day}`;
}

function extractErrorMessage(err: unknown, fallback: string): string {
  if (typeof err === "object" && err !== null && "response" in err) {
    const resp = (err as { response?: { data?: { message?: string } } }).response;
    if (resp?.data?.message) return resp.data.message;
  }
  return fallback;
}

/**
 * Fullscreen ERP-style Website Orders Fulfillment Dialog for POS.
 * Defaults to Status = Processing and Date Range = Today (Asia/Colombo),
 * strictly scoped to current-month website orders and read-only after shipping.
 */
export default function POSOnlineOrdersDialog({
  open,
  onClose,
  initialOrderId,
  onOrderProcessed,
}: POSOnlineOrdersDialogProps) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useState<string>("Processing");
  const [dateRange, setDateRange] = useState<[string, string]>(() => {
    const today = getCurrentSLDateString();
    return [today, today];
  });
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [courier, setCourier] = useState<string>("Domex");
  const [trackingNumber, setTrackingNumber] = useState("");
  const fetchSeqRef = useRef(0);

  const fetchOrders = useCallback(async (opts: OrderQueryOpts) => {
    const seq = ++fetchSeqRef.current;
    setLoading(true);
    try {
      const startDate = clampDateToCurrentSLMonth(opts.dateRange[0]);
      const endDate = clampDateToCurrentSLMonth(opts.dateRange[1]);
      const params: Record<string, string | number> = {
        size: 200,
        from: "Website",
        startDate,
        endDate,
      };
      if (opts.status && opts.status !== "ALL") {
        params.status = opts.status;
      }
      if (opts.search.trim()) {
        params.search = opts.search.trim();
      }

      let fetchedOrders: Order[] = [];
      let usedPosFallback = false;
      try {
        const res = await api.get("/api/v1/erp/orders", { params });
        const list = res.data?.data || res.data?.dataList || res.data || [];
        fetchedOrders = Array.isArray(list) ? list : [];
      } catch {
        usedPosFallback = true;
        try {
          const posRes = await api.get("/api/v1/pos/orders", { params });
          const list = posRes.data?.data || posRes.data || [];
          fetchedOrders = Array.isArray(list) ? list : [];
        } catch (posErr) {
          console.warn("Could not fetch remote orders", posErr);
        }
      }

      const scoped = fetchedOrders.filter((o) => {
        if (!isWebsiteOrderInCurrentMonth(o)) return false;
        if (usedPosFallback) {
          if (
            opts.status !== "ALL" &&
            (o.status || "").trim().toLowerCase() !== opts.status.toLowerCase()
          ) {
            return false;
          }
          const dayKey = getOrderSLDayKey(o);
          if (dayKey && (dayKey < startDate || dayKey > endDate)) {
            return false;
          }
        }
        return true;
      });

      if (seq === fetchSeqRef.current) {
        setOrders(scoped);
      }
      return scoped;
    } catch (err) {
      console.error("Failed to load orders:", err);
      toast.error("Failed to load orders");
      return [];
    } finally {
      if (seq === fetchSeqRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!open) return;

    const todaySL = getCurrentSLDateString();
    const monthBounds = getCurrentSLMonthBounds();

    if (initialOrderId) {
      const monthRange: [string, string] = [monthBounds.startDate, monthBounds.endDate];
      setDateRange(monthRange);
      setSearchQuery(initialOrderId);
      setSelectedOrder(null);

      void (async () => {
        let resolvedStatus = "ALL";
        try {
          const res = await api.get(`/api/v1/erp/orders/${initialOrderId}`);
          const single: Order | undefined = res.data?.order || res.data?.data || res.data;
          if (single?.orderId && isWebsiteOrderInCurrentMonth(single)) {
            const matchedOpt = STATUS_FILTER_OPTIONS.find(
              (opt) => opt.value.toLowerCase() === (single.status || "").trim().toLowerCase(),
            );
            if (matchedOpt) {
              resolvedStatus = matchedOpt.value;
            }
            setStatusFilter(resolvedStatus);
            setSelectedOrder(single);
            setCourier(single.courier || "Domex");
            setTrackingNumber(single.trackingNumber || "");
            await fetchOrders({
              status: resolvedStatus,
              dateRange: monthRange,
              search: initialOrderId,
            });
            return;
          }
        } catch {
          // Fallback to filtered order list search
        }

        setStatusFilter(resolvedStatus);
        const list = await fetchOrders({
          status: resolvedStatus,
          dateRange: monthRange,
          search: initialOrderId,
        });
        const fromList = list.find(
          (o) => o.orderId?.toLowerCase() === initialOrderId.toLowerCase(),
        );
        if (fromList) {
          setSelectedOrder(fromList);
          setCourier(fromList.courier || "Domex");
          setTrackingNumber(fromList.trackingNumber || "");
        }
      })();
    } else {
      const todayRange: [string, string] = [todaySL, todaySL];
      setStatusFilter("Processing");
      setDateRange(todayRange);
      setSearchQuery("");
      setSelectedOrder(null);
      void fetchOrders({
        status: "Processing",
        dateRange: todayRange,
        search: "",
      });
    }
  }, [open, initialOrderId, fetchOrders]);

  const handleClose = () => {
    setSelectedOrder(null);
    onClose();
  };

  const handleSelectOrder = (order: Order) => {
    setSelectedOrder(order);
    setCourier(order.courier || "Domex");
    setTrackingNumber(order.trackingNumber || "");

    void api
      .get(`/api/v1/erp/orders/${order.orderId}`)
      .then((res) => {
        const fresh: Order | undefined = res.data?.order || res.data?.data || res.data;
        if (fresh?.orderId) {
          setSelectedOrder((curr) => (curr?.orderId === order.orderId ? fresh : curr));
          setCourier((prev) => fresh.courier || prev);
          setTrackingNumber((prev) => fresh.trackingNumber || prev);
        }
      })
      .catch(() => {
        // Keep the list row order snapshot if single lookup is unavailable
      });
  };

  const handleConfirmOrder = async (order: Order) => {
    setProcessingId(order.orderId);
    try {
      const res = await api.post(`/api/v1/erp/orders/${order.orderId}/confirm`, {
        overrideHighRisk: false,
        sendNotification: true,
      });
      toast.success(`Order #${order.orderId} confirmed for Processing!`);

      const updated: Order = res.data?.order || {
        ...order,
        status: "Processing",
      };
      setSelectedOrder((curr) => (curr?.orderId === order.orderId ? updated : curr));
      void fetchOrders({ status: statusFilter, dateRange, search: searchQuery });
      onOrderProcessed?.();
    } catch (err: unknown) {
      toast.error(extractErrorMessage(err, "Failed to confirm order"));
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
      const res = await api.post(`/api/v1/erp/orders/${order.orderId}/ship`, {
        courier: selectedCourier,
        trackingNumber: tn,
        sendNotification: true,
      });
      toast.success(`Order #${order.orderId} dispatched & marked Shipped!`);

      const updated: Order = res.data?.order || {
        ...order,
        status: "Shipped",
        courier: selectedCourier,
        trackingNumber: tn,
      };
      setSelectedOrder((curr) => (curr?.orderId === order.orderId ? updated : curr));
      setTrackingNumber(updated.trackingNumber || tn);
      setCourier(updated.courier || selectedCourier);
      void fetchOrders({ status: statusFilter, dateRange, search: searchQuery });
      onOrderProcessed?.();
    } catch (err: unknown) {
      console.error("Process order error:", err);
      toast.error(extractErrorMessage(err, "Failed to ship order"));
    } finally {
      setProcessingId(null);
    }
  };

  const handlePrintSlip = async (order: Order) => {
    try {
      if (isTauriApp()) {
        await printInvoiceDirect(order);
        toast.success("Order slip printed!");
        return;
      }
      const blob = await pdf(<POSInvoicePDF order={order} />).toBlob();
      const url = URL.createObjectURL(blob);
      window.open(url, "_blank");
    } catch (err: unknown) {
      console.error("Print slip error:", err);
      toast.error(
        extractErrorMessage(
          err,
          isTauriApp() ? "Failed to print order slip" : "Failed to generate order slip",
        ),
      );
    }
  };

  const handleStatusChange = (nextStatus: string) => {
    setStatusFilter(nextStatus);
    void fetchOrders({ status: nextStatus, dateRange, search: searchQuery });
  };

  const handleDateRangeChange = (nextRange: [string, string]) => {
    setDateRange(nextRange);
    void fetchOrders({ status: statusFilter, dateRange: nextRange, search: searchQuery });
  };

  const handleApplyFilter = () => {
    void fetchOrders({ status: statusFilter, dateRange, search: searchQuery });
  };

  const handleResetFilters = () => {
    const todaySL = getCurrentSLDateString();
    const todayRange: [string, string] = [todaySL, todaySL];
    setStatusFilter("Processing");
    setDateRange(todayRange);
    setSearchQuery("");
    void fetchOrders({ status: "Processing", dateRange: todayRange, search: "" });
  };

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return orders;
    return orders.filter(
      (o) =>
        o.orderId?.toLowerCase().includes(q) ||
        o.customer?.name?.toLowerCase().includes(q) ||
        o.customer?.shippingName?.toLowerCase().includes(q) ||
        o.customer?.email?.toLowerCase().includes(q) ||
        o.customer?.phone?.toLowerCase().includes(q) ||
        o.customer?.shippingPhone?.toLowerCase().includes(q) ||
        o.customer?.shippingAddress?.toLowerCase().includes(q) ||
        o.customer?.shippingCity?.toLowerCase().includes(q) ||
        o.customer?.address?.toLowerCase().includes(q) ||
        o.customer?.city?.toLowerCase().includes(q) ||
        o.trackingNumber?.toLowerCase().includes(q),
    );
  }, [orders, searchQuery]);

  return (
    <Modal
      {...POS_FULLSCREEN_MODAL_PROPS}
      open={open}
      onCancel={handleClose}
      footer={null}
      closeIcon={null}
    >
      {/* Persistent Top Studio Header */}
      <div className="flex justify-between items-center gap-3 px-4 py-3 sm:px-6 sm:py-4 border-b border-white/15 bg-brand text-[#f7f6f2] shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-[10px] bg-white/12 border border-white/20 flex items-center justify-center text-[#f7f6f2] shrink-0">
            <IconTruck size={20} />
          </div>
          <div className="min-w-0">
            <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-white/75 block truncate font-mono">
              ORDER FULFILLMENT • WEBSITE ORDERS
            </span>
            <h2 className="text-base sm:text-xl font-bold text-[#f7f6f2] tracking-tight leading-tight m-0 truncate font-display">
              {selectedOrder
                ? `Order #${selectedOrder.orderId?.toUpperCase()}`
                : "Orders Processing"}
            </h2>
          </div>
        </div>

        <button
          type="button"
          onClick={handleClose}
          aria-label="Close orders dialog"
          className="flex items-center justify-center w-9 h-9 rounded-[10px] text-white/80 hover:text-white hover:bg-white/12 transition-colors cursor-pointer shrink-0 border-none bg-transparent"
        >
          <IconX size={20} />
        </button>
      </div>

      {/* Single-View Fullscreen Workspace: List View OR Full Order Process View */}
      {selectedOrder ? (
        <OnlineOrderDetailView
          order={selectedOrder}
          processingId={processingId}
          courier={courier}
          trackingNumber={trackingNumber}
          onCourierChange={setCourier}
          onTrackingChange={setTrackingNumber}
          onBack={() => setSelectedOrder(null)}
          onConfirmOrder={handleConfirmOrder}
          onDispatchOrder={handleProcessOrder}
          onPrintSlip={handlePrintSlip}
        />
      ) : (
        <OnlineOrderListView
          orders={filteredOrders}
          loading={loading}
          statusFilter={statusFilter}
          searchQuery={searchQuery}
          dateRange={dateRange}
          onStatusChange={handleStatusChange}
          onSearchChange={setSearchQuery}
          onDateRangeChange={handleDateRangeChange}
          onApplyFilter={handleApplyFilter}
          onResetFilters={handleResetFilters}
          onSelectOrder={handleSelectOrder}
        />
      )}
    </Modal>
  );
}
