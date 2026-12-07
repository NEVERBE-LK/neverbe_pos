import React, { useState } from "react";
import { Drawer, Button, Tooltip, Popconfirm } from "antd";
import {
  IconBell,
  IconCheck,
  IconTruck,
  IconClock,
  IconCash,
  IconCreditCard,
  IconTrash,
  IconX,
} from "@tabler/icons-react";
import { POSNotification } from "@/hooks/usePOSNotifications";
import { formatSLDate } from "@/utils/date";

interface POSNotificationDrawerProps {
  open: boolean;
  onClose: () => void;
  notifications: POSNotification[];
  unreadCount: number;
  onMarkAsRead: (id: string) => void;
  onMarkAllAsRead: () => void;
  onDelete: (id: string) => void;
  onClearAll: () => void;
  onOpenOrder: (orderId: string) => void;
}

export default function POSNotificationDrawer({
  open,
  onClose,
  notifications,
  unreadCount,
  onMarkAsRead,
  onMarkAllAsRead,
  onDelete,
  onClearAll,
  onOpenOrder,
}: POSNotificationDrawerProps) {
  const [filter, setFilter] = useState<"ALL" | "COD" | "PAID">("ALL");

  const filtered = notifications.filter((n) => {
    if (filter === "ALL") return true;
    const meta = n.metadata || {};
    const method = (meta.paymentMethod || "").toLowerCase();
    const methodId = (meta.paymentMethodId || "").toUpperCase();
    const title = (n.title || "").toLowerCase();
    const msg = (n.message || "").toLowerCase();

    const isCod =
      method === "cod" ||
      methodId === "PM-001" ||
      method.includes("cash on delivery") ||
      title.includes("cod") ||
      msg.includes("cash on delivery");

    if (filter === "COD") return isCod;
    if (filter === "PAID") return !isCod;
    return true;
  });

  const handleProcessOrder = (n: POSNotification) => {
    if (!n.read) {
      onMarkAsRead(n.id);
    }
    const orderId = n.metadata?.orderId;
    if (orderId) {
      onOpenOrder(orderId);
      onClose();
    }
  };

  return (
    <Drawer
      title={
        <div className="flex flex-col gap-2.5 w-full min-w-0">
          {/* Row 1: Title + Custom Close Button */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-[#183d2b] text-white flex items-center justify-center font-bold shadow-xs shrink-0">
                <IconBell size={17} />
              </div>
              <div className="flex flex-col min-w-0">
                <span className="font-black tracking-tight uppercase text-xs text-neutral-900 font-mono truncate">
                  Order Alerts
                </span>
                <span className="text-[9px] font-bold text-neutral-400 uppercase tracking-widest font-mono truncate">
                  {unreadCount} Unread
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close alerts"
              className="w-8 h-8 rounded-xl bg-neutral-100 hover:bg-neutral-200 text-neutral-600 flex items-center justify-center border-none cursor-pointer shrink-0 transition-colors"
            >
              <IconX size={16} />
            </button>
          </div>

          {/* Row 2: Mark all / Clear all */}
          {(unreadCount > 0 || notifications.length > 0) && (
            <div className="flex flex-wrap items-center gap-1.5">
              {unreadCount > 0 && (
                <Button
                  type="text"
                  size="small"
                  icon={<IconCheck size={13} />}
                  onClick={onMarkAllAsRead}
                  className="text-neutral-900 font-extrabold text-[10px] uppercase tracking-wider bg-neutral-100 hover:bg-neutral-200 rounded-lg px-2.5 h-7 font-mono"
                >
                  Mark all read
                </Button>
              )}
              {notifications.length > 0 && (
                <Popconfirm
                  title="Clear all notifications?"
                  description="This will permanently remove all order alerts."
                  onConfirm={onClearAll}
                  okText="Clear"
                  okButtonProps={{ danger: true }}
                  placement="bottomLeft"
                >
                  <Button
                    type="text"
                    size="small"
                    icon={<IconTrash size={13} />}
                    className="text-red-600 hover:text-red-700 font-extrabold text-[10px] uppercase tracking-wider bg-red-50 hover:bg-red-100 rounded-lg px-2.5 h-7 font-mono"
                  >
                    Clear all
                  </Button>
                </Popconfirm>
              )}
            </div>
          )}

          {/* Row 3: 3-Column Filter Grid (Zero clipping on 320px) */}
          <div className="grid grid-cols-3 gap-1 bg-neutral-100 p-1 rounded-xl">
            {(
              [
                { key: "ALL", label: "All" },
                { key: "COD", label: "COD" },
                { key: "PAID", label: "Paid" },
              ] as const
            ).map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setFilter(t.key)}
                className={`text-[10px] font-bold uppercase tracking-wider h-8 rounded-lg transition-colors font-mono cursor-pointer truncate border-none ${
                  filter === t.key
                    ? "bg-[#183d2b] text-white shadow-xs"
                    : "bg-transparent text-neutral-500 hover:text-[#111210]"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
      }
      placement="right"
      closable={false}
      onClose={onClose}
      open={open}
      width={typeof window !== "undefined" && window.innerWidth < 640 ? "100%" : 520}
      className="pos-drawer"
      styles={{ body: { padding: "12px", backgroundColor: "#f9fafb" } }}
    >
      {filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 opacity-60">
          <IconBell size={40} className="text-neutral-300 mb-3" />
          <span className="text-xs font-black uppercase tracking-widest text-neutral-400 font-mono">
            No Order Alerts
          </span>
          <span className="text-[11px] font-medium text-neutral-400 mt-1 text-center max-w-[220px]">
            COD and confirmed Paid PayHere/Koko orders will alert here in real-time.
          </span>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {filtered.map((item) => {
            const meta = item.metadata || {};
            const isCod =
              (meta.paymentMethod || "").toLowerCase().includes("cod") ||
              (meta.paymentMethodId || "") === "PM-001" ||
              (item.title || "").toLowerCase().includes("cod");

            const formattedTime = formatSLDate(item.createdAt);

            return (
              <div
                key={item.id}
                className={`p-3.5 sm:p-4 rounded-2xl border transition-all duration-200 relative overflow-hidden group ${
                  item.read
                    ? "bg-white/80 border-neutral-200 opacity-75"
                    : "bg-white border-neutral-300 shadow-sm"
                }`}
              >
                {!item.read && (
                  <div className="absolute top-0 left-0 w-1.5 h-full bg-[#183d2b]" />
                )}

                <div className="flex flex-col gap-2 min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {isCod ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[9px] font-black uppercase tracking-wider bg-amber-500/10 text-amber-700 border border-amber-500/20 font-mono whitespace-nowrap">
                          <IconCash size={12} />
                          COD Order
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[9px] font-black uppercase tracking-wider bg-emerald-500/10 text-emerald-700 border border-emerald-500/20 font-mono whitespace-nowrap">
                          <IconCreditCard size={12} />
                          Paid ({meta.paymentMethod || "Online"})
                        </span>
                      )}
                    </div>
                    {formattedTime && (
                      <span className="text-[9px] font-bold text-neutral-400 uppercase tracking-wider font-mono flex items-center gap-1 whitespace-nowrap">
                        <IconClock size={11} />
                        {formattedTime}
                      </span>
                    )}
                  </div>

                  <div className="min-w-0">
                    <h4 className="text-xs font-black uppercase tracking-tight text-neutral-900 font-mono m-0 break-words">
                      {item.title}
                    </h4>
                    <p className="text-[11px] text-neutral-600 mt-1 line-clamp-2 leading-relaxed break-words m-0">
                      {item.message}
                    </p>
                  </div>

                  {(meta.orderId || meta.customerName || meta.total !== undefined) && (
                    <div className="mt-1 p-2.5 rounded-xl bg-neutral-50 border border-neutral-200/80 grid grid-cols-2 gap-2 text-[10px]">
                      {meta.orderId && (
                        <div className="min-w-0">
                          <span className="text-neutral-400 uppercase tracking-widest font-mono text-[8px] block">
                            Order Ref
                          </span>
                          <span className="font-black text-neutral-900 font-mono truncate block">
                            #{meta.orderId}
                          </span>
                        </div>
                      )}
                      {meta.total !== undefined && (
                        <div className="min-w-0 text-right">
                          <span className="text-neutral-400 uppercase tracking-widest font-mono text-[8px] block">
                            Total
                          </span>
                          <span className="font-black text-neutral-900 font-mono">
                            Rs. {Number(meta.total).toLocaleString()}
                          </span>
                        </div>
                      )}
                      {meta.customerName && (
                        <div className="col-span-2 min-w-0">
                          <span className="text-neutral-400 uppercase tracking-widest font-mono text-[8px] block">
                            Customer
                          </span>
                          <span className="font-semibold text-neutral-800 truncate block">
                            {meta.customerName}
                          </span>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="mt-1 pt-2.5 border-t border-neutral-100 flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => handleProcessOrder(item)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#183d2b] hover:bg-[#112c1f] text-white font-bold text-[10px] uppercase tracking-wider rounded-[10px] transition-colors shadow-xs cursor-pointer font-mono border-none"
                    >
                      <IconTruck size={13} />
                      Process Order
                    </button>
                    <div className="flex items-center gap-2">
                      {!item.read && (
                        <button
                          type="button"
                          onClick={() => onMarkAsRead(item.id)}
                          className="text-[9px] font-extrabold uppercase tracking-wider text-neutral-400 hover:text-black font-mono cursor-pointer border-none bg-transparent"
                        >
                          Mark as Read
                        </button>
                      )}
                      <Tooltip title="Delete notification">
                        <button
                          type="button"
                          aria-label="Delete notification"
                          onClick={() => onDelete(item.id)}
                          className="w-7 h-7 inline-flex items-center justify-center rounded-lg text-neutral-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer border-none bg-transparent"
                        >
                          <IconTrash size={14} />
                        </button>
                      </Tooltip>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Drawer>
  );
}
