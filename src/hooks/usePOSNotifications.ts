import { useEffect, useState, useRef, useCallback } from "react";
import toast from "react-hot-toast";
import api from "@/lib/api";
import { usePOSAuth } from "@/context/POSAuthContext";
import { playNotificationChime } from "@/utils/audioChime";
import { isTauriApp } from "@/lib/printer";
import {
  isPermissionGranted,
  requestPermission,
  sendNotification,
} from "@tauri-apps/plugin-notification";

export interface POSNotification {
  id: string;
  type: "ORDER" | "STOCK" | "SYSTEM";
  title: string;
  message: string;
  metadata?: {
    orderId?: string;
    paymentStatus?: string;
    paymentMethod?: string;
    paymentMethodId?: string;
    status?: string;
    total?: number;
    customerName?: string;
    [key: string]: any;
  };
  read: boolean;
  createdAt: any;
}

export const isOrderAlertEligible = (n: Partial<POSNotification>) => {
  if (n.type !== "ORDER") return true;
  const meta = n.metadata || {};
  const title = (n.title || "").toLowerCase();
  const body = (n.message || "").toLowerCase();

  const paymentStatus = (meta.paymentStatus || "").toLowerCase();
  const paymentMethod = (meta.paymentMethod || "").toLowerCase();
  const paymentMethodId = (meta.paymentMethodId || "").toUpperCase();

  // 1. Explicitly failed payments or cancellations are NEVER eligible
  if (
    paymentStatus === "failed" ||
    title.includes("failed") ||
    body.includes("failed") ||
    paymentStatus === "cancelled" ||
    title.includes("cancelled")
  ) {
    return false;
  }

  // 2. Identify COD orders (Cash On Delivery)
  const isCod =
    paymentMethod === "cod" ||
    paymentMethodId === "PM-001" ||
    paymentMethod.includes("cash on delivery") ||
    title.includes("cod") ||
    body.includes("cash on delivery");

  // 3. Identify Paid orders
  const isPaid =
    paymentStatus === "paid" ||
    paymentStatus === "completed" ||
    title.includes("paid") ||
    body.includes("paid");

  // 4. Online Gateways (PayHere, Koko, Card, etc.) MUST be Paid. Non-paid are strictly suppressed!
  const isOnlineGateway =
    paymentMethod.includes("payhere") ||
    paymentMethod.includes("koko") ||
    paymentMethod.includes("card") ||
    paymentMethod.includes("online") ||
    paymentMethodId === "PM-002" ||
    paymentMethodId === "PM-003" ||
    paymentMethodId === "PM-006" ||
    title.includes("payhere") ||
    title.includes("koko") ||
    body.includes("payhere") ||
    body.includes("koko");

  if (isOnlineGateway) {
    return isPaid;
  }

  // 5. If paymentStatus is explicitly Pending and not COD: Suppress
  if (paymentStatus === "pending" && !isCod) {
    return false;
  }

  // 6. Confirmed targets: COD orders OR Paid online orders
  return isCod || isPaid;
};

const POLL_INTERVAL_MS = 15000;

export const usePOSNotifications = (
  onNewOrderAlert?: (item: POSNotification) => void,
) => {
  const { currentUser } = usePOSAuth();
  const userId = currentUser?.userId || "";
  const [notifications, setNotifications] = useState<POSNotification[]>([]);
  const initialLoadRef = useRef(true);
  const seenIdsRef = useRef<Set<string>>(new Set());
  const inFlightRef = useRef(false);
  const onNewOrderAlertRef = useRef(onNewOrderAlert);
  const unreadCount = notifications.filter((n) => !n.read).length;

  useEffect(() => {
    onNewOrderAlertRef.current = onNewOrderAlert;
  }, [onNewOrderAlert]);

  const fetchNotifications = useCallback(async () => {
    if (!userId || !navigator.onLine || inFlightRef.current) return;
    inFlightRef.current = true;
    try {
      const res = await api.get("/api/v1/erp/notifications?limit=30");
      const rawDocs: POSNotification[] = Array.isArray(res.data) ? res.data : [];
      const eligible = rawDocs.filter(isOrderAlertEligible);

      if (!initialLoadRef.current) {
        for (const item of eligible) {
          if (!seenIdsRef.current.has(item.id) && !item.read) {
            playNotificationChime();

            const paymentLabel =
              (item.metadata?.paymentMethod || "").toLowerCase().includes("cod") ||
              (item.metadata?.paymentMethodId || "") === "PM-001"
                ? "COD"
                : "Paid Online";

            toast.success(
              `${item.title} (${paymentLabel}): ${item.message}`,
              {
                icon: "🔔",
                duration: 6000,
              },
            );

            if (isTauriApp()) {
              void (async () => {
                try {
                  let granted = await isPermissionGranted();
                  if (!granted) {
                    granted = (await requestPermission()) === "granted";
                  }
                  if (granted) {
                    sendNotification({
                      title: `${item.title} (${paymentLabel})`,
                      body: item.message,
                    });
                  }
                } catch {
                  // Ignore OS notification errors
                }
              })();
            }

            onNewOrderAlertRef.current?.(item);
          }
        }
      } else {
        initialLoadRef.current = false;
      }

      for (const item of eligible) {
        seenIdsRef.current.add(item.id);
      }

      setNotifications(eligible);
    } catch (err: any) {
      console.warn(
        "[usePOSNotifications] Failed to poll notifications:",
        err?.message || err,
      );
    } finally {
      inFlightRef.current = false;
    }
  }, [userId]);

  // Mark single notification as read
  const markAsRead = useCallback(async (id: string) => {
    try {
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, read: true } : n)),
      );
      await api.patch("/api/v1/erp/notifications", { id });
    } catch (err) {
      console.debug("[usePOSNotifications] Failed to update read status:", err);
      void fetchNotifications();
    }
  }, [fetchNotifications]);

  // Mark all notifications as read
  const markAllAsRead = useCallback(async () => {
    try {
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
      await api.patch("/api/v1/erp/notifications", { all: true });
      toast.success("All notifications marked as read");
    } catch (err) {
      console.debug("[usePOSNotifications] Failed to mark all as read:", err);
      void fetchNotifications();
    }
  }, [fetchNotifications]);

  // Delete single notification
  const deleteNotification = useCallback(async (id: string) => {
    setNotifications((prev) => prev.filter((n) => n.id !== id));
    seenIdsRef.current.delete(id);
    try {
      await api.delete(`/api/v1/erp/notifications/${encodeURIComponent(id)}`);
    } catch (err) {
      console.debug("[usePOSNotifications] Failed to delete notification:", err);
      toast.error("Failed to delete notification");
      void fetchNotifications();
    }
  }, [fetchNotifications]);

  // Clear all notifications
  const clearAllNotifications = useCallback(async () => {
    setNotifications([]);
    seenIdsRef.current.clear();
    try {
      await api.delete("/api/v1/erp/notifications", { params: { all: true } });
      toast.success("All notifications cleared");
    } catch (err) {
      console.debug("[usePOSNotifications] Failed to clear notifications:", err);
      toast.error("Failed to clear notifications");
      void fetchNotifications();
    }
  }, [fetchNotifications]);

  useEffect(() => {
    if (!userId) {
      setNotifications([]);
      initialLoadRef.current = true;
      seenIdsRef.current.clear();
      return;
    }

    void fetchNotifications();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void fetchNotifications();
      }
    }, POLL_INTERVAL_MS);

    return () => window.clearInterval(timer);
  }, [userId, fetchNotifications]);

  return {
    notifications,
    unreadCount,
    markAsRead,
    markAllAsRead,
    deleteNotification,
    clearAllNotifications,
  };
};
