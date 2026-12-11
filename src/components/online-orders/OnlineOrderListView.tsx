import React from "react";
import { Table, Input, Select, DatePicker, Button } from "antd";
import type { ColumnsType } from "antd/es/table";
import dayjs from "dayjs";
import {
  IconSearch,
  IconFilter,
  IconX,
  IconCalendar,
  IconTruck,
  IconChevronRight,
  IconLock,
} from "@tabler/icons-react";
import type { Order } from "@/model/Order";
import {
  formatSLDate,
  getCurrentSLDateString,
  getCurrentSLMonthBounds,
  getCurrentSLMonthKey,
  clampDateToCurrentSLMonth,
} from "@/utils/date";
import {
  STATUS_FILTER_OPTIONS,
  getOrderFinancialSummary,
  getOrderStageFlags,
  formatLKR,
} from "./orderUtils";
import { OrderStatusBadge, PaymentStatusBadge } from "./OrderStatusBadges";

const { RangePicker } = DatePicker;

interface OnlineOrderListViewProps {
  orders: Order[];
  loading: boolean;
  statusFilter: string;
  searchQuery: string;
  dateRange: [string, string];
  onStatusChange: (status: string) => void;
  onSearchChange: (q: string) => void;
  onDateRangeChange: (range: [string, string]) => void;
  onApplyFilter: () => void;
  onResetFilters: () => void;
  onSelectOrder: (order: Order) => void;
}

/**
 * ERP-style Order List view rendered inside the fullscreen POS Orders Processing modal.
 * Pre-selects `Processing` + Today (Asia/Colombo) and restricts date selection strictly
 * to the current Asia/Colombo calendar month.
 */
export const OnlineOrderListView: React.FC<OnlineOrderListViewProps> = ({
  orders,
  loading,
  statusFilter,
  searchQuery,
  dateRange,
  onStatusChange,
  onSearchChange,
  onDateRangeChange,
  onApplyFilter,
  onResetFilters,
  onSelectOrder,
}) => {
  const todaySL = getCurrentSLDateString();
  const monthKey = getCurrentSLMonthKey();
  const monthBounds = getCurrentSLMonthBounds();
  const isTodaySelected = dateRange[0] === todaySL && dateRange[1] === todaySL;
  const isFullMonthSelected =
    dateRange[0] === monthBounds.startDate && dateRange[1] === monthBounds.endDate;

  const columns: ColumnsType<Order> = [
    {
      title: "Order Details",
      key: "orderDetails",
      width: 240,
      render: (_: unknown, order: Order) => {
        const { isCOD, shippingFee } = getOrderFinancialSummary(order);
        return (
          <div className="flex flex-col gap-1 py-0.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-mono font-extrabold text-xs text-text-main">
                #{order.orderId?.toUpperCase()}
              </span>
              <span className="px-1.5 py-0.5 rounded bg-surface border border-card-border text-[9px] font-bold uppercase tracking-wider text-text-sub font-mono">
                WEBSITE
              </span>
              {isCOD && order.riskStatus === "HIGH_RISK" && (
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider border font-mono ${
                    order.deliveryFeePrepaid
                      ? "text-emerald-700 bg-emerald-50 border-emerald-200"
                      : "text-rose-700 bg-rose-50 border-rose-200"
                  }`}
                >
                  HIGH RISK • {order.deliveryFeePrepaid ? "FEE PAID" : `FEE PENDING (${formatLKR(shippingFee)})`}
                </span>
              )}
            </div>
            <span className="text-[11px] text-text-muted font-mono flex items-center gap-1">
              <IconCalendar size={12} />
              {formatSLDate(order.createdAt) || "-"}
            </span>
          </div>
        );
      },
    },
    {
      title: "Customer",
      key: "customer",
      render: (_: unknown, order: Order) => {
        const city =
          order.customer?.shippingCity ||
          order.deliveryAddress?.city ||
          order.customer?.city;
        return (
          <div className="flex flex-col py-0.5 min-w-0">
            <span className="font-bold text-xs text-text-main truncate">
              {order.customer?.name || order.customer?.shippingName || "Guest"}
            </span>
            <span className="text-[11px] text-text-sub font-mono">
              {order.customer?.phone || order.customer?.shippingPhone || "No phone"} •{" "}
              {order.items?.length || 0} item
              {(order.items?.length || 0) === 1 ? "" : "s"}
            </span>
            {city && (
              <span className="text-[10px] text-text-muted truncate">
                {city}
              </span>
            )}
          </div>
        );
      },
    },
    {
      title: "Payment",
      key: "payment",
      align: "center",
      width: 150,
      render: (_: unknown, order: Order) => (
        <div className="flex flex-col items-center gap-1 py-0.5">
          <PaymentStatusBadge status={order.paymentStatus} />
          <span className="text-[10px] text-text-muted font-bold uppercase tracking-wider font-mono">
            {order.paymentMethod || "COD"}
          </span>
        </div>
      ),
    },
    {
      title: "Order Total",
      key: "total",
      align: "right",
      width: 160,
      render: (_: unknown, order: Order) => {
        const { isFeePrepaid, codBalanceDue } = getOrderFinancialSummary(order);
        return (
          <div className="flex flex-col items-end py-0.5">
            <span className="font-black text-xs text-emerald-700 font-mono">
              {formatLKR(order.total)}
            </span>
            {isFeePrepaid && codBalanceDue > 0 && (
              <span className="text-[10px] font-bold text-amber-800 font-mono">
                COD Due: {formatLKR(codBalanceDue)}
              </span>
            )}
          </div>
        );
      },
    },
    {
      title: "Fulfillment",
      key: "status",
      align: "center",
      width: 170,
      render: (_: unknown, order: Order) => (
        <div className="flex flex-col items-center gap-1 py-0.5">
          <OrderStatusBadge status={order.status} />
          {(order.courier || order.trackingNumber) && (
            <span className="text-[10px] font-mono text-text-sub truncate max-w-[155px]">
              {[order.courier, order.trackingNumber].filter(Boolean).join(" • ")}
            </span>
          )}
        </div>
      ),
    },
    {
      title: "Action",
      key: "action",
      align: "right",
      width: 120,
      render: (_: unknown, order: Order) => {
        const { isReadOnlyAfterShipping } = getOrderStageFlags(order.status);
        return (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSelectOrder(order);
              }}
              className={`inline-flex flex-row items-center justify-center gap-1.5 h-8 px-3 rounded-lg font-mono text-[11px] font-bold uppercase tracking-wider whitespace-nowrap shrink-0 cursor-pointer transition-colors border ${
                isReadOnlyAfterShipping
                  ? "border-card-border bg-surface hover:bg-panel text-text-main"
                  : "border-brand bg-brand hover:bg-brand-hover text-white"
              }`}
            >
              {isReadOnlyAfterShipping ? (
                <>
                  <IconLock size={13} className="shrink-0 text-text-sub" />
                  <span>View</span>
                </>
              ) : (
                <>
                  <span>Process</span>
                  <IconChevronRight size={14} className="shrink-0" />
                </>
              )}
            </button>
          </div>
        );
      },
    },
  ];

  return (
    <div className="flex-1 overflow-y-auto p-3.5 sm:p-6 space-y-4 sm:space-y-5 bg-canvas">
      <div className="max-w-7xl mx-auto space-y-4">
        {/* ERP-Style Filter Toolbar */}
        <div className="bg-card border border-card-border rounded-2xl p-3.5 sm:p-4 shadow-xs space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 sm:gap-3 items-center">
            {/* Search */}
            <div className="lg:col-span-4">
              <Input
                allowClear
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                onPressEnter={onApplyFilter}
                placeholder="Search Order ID, Customer, Phone, Tracking..."
                prefix={<IconSearch size={15} className="text-text-muted" />}
                className="h-10 rounded-xl font-mono text-xs pos-search-input"
              />
            </div>

            {/* Status Filter (Payment Pending omitted per POS policy) */}
            <div className="lg:col-span-3">
              <Select
                value={statusFilter}
                onChange={onStatusChange}
                options={STATUS_FILTER_OPTIONS}
                className="w-full h-10 text-xs font-semibold"
                popupMatchSelectWidth={false}
              />
            </div>

            {/* Date Range Picker locked to current Asia/Colombo month */}
            <div className="lg:col-span-3">
              <RangePicker
                allowClear={false}
                value={[dayjs(dateRange[0]), dayjs(dateRange[1])]}
                format="YYYY-MM-DD"
                disabledDate={(current) =>
                  Boolean(current && current.format("YYYY-MM") !== monthKey)
                }
                onChange={(dates) => {
                  if (dates && dates[0] && dates[1]) {
                    const start = clampDateToCurrentSLMonth(dates[0].format("YYYY-MM-DD"));
                    const end = clampDateToCurrentSLMonth(dates[1].format("YYYY-MM-DD"));
                    onDateRangeChange(start <= end ? [start, end] : [end, start]);
                  }
                }}
                className="h-10 w-full rounded-xl border-card-border text-xs font-mono"
              />
            </div>

            {/* Filter & Reset */}
            <div className="lg:col-span-2 flex items-center gap-2">
              <Button
                type="primary"
                icon={<IconFilter size={15} />}
                onClick={onApplyFilter}
                className="h-10 px-3.5 rounded-xl text-xs font-bold flex-1 !bg-brand hover:!bg-brand-hover border-none"
              >
                Filter
              </Button>
              <Button
                icon={<IconX size={14} />}
                onClick={onResetFilters}
                title="Reset to Processing + Today"
                className="h-10 px-3 rounded-xl text-xs font-semibold border-card-border text-text-sub hover:text-text-main bg-surface"
              >
                Reset
              </Button>
            </div>
          </div>

          {/* Quick Range Bar & Scope Indicator */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-card-border/70">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-text-muted mr-1">
                Quick Range:
              </span>
              <button
                type="button"
                onClick={() => onDateRangeChange([todaySL, todaySL])}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-bold transition-colors cursor-pointer border ${
                  isTodaySelected
                    ? "bg-brand text-white border-brand"
                    : "bg-surface text-text-sub border-card-border hover:bg-panel"
                }`}
              >
                Today ({todaySL})
              </button>
              <button
                type="button"
                onClick={() => onDateRangeChange([monthBounds.startDate, monthBounds.endDate])}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-bold transition-colors cursor-pointer border ${
                  isFullMonthSelected
                    ? "bg-brand text-white border-brand"
                    : "bg-surface text-text-sub border-card-border hover:bg-panel"
                }`}
              >
                This Month ({monthKey})
              </button>
            </div>

            <span className="text-[11px] font-mono font-semibold text-text-sub">
              Showing <strong className="text-text-main">{orders.length}</strong> website order
              {orders.length === 1 ? "" : "s"} • {dateRange[0]}
              {dateRange[1] !== dateRange[0] ? ` → ${dateRange[1]}` : ""} (Current Month Scope)
            </span>
          </div>
        </div>

        {/* Desktop Table View (ERP Style) */}
        <div className="hidden md:block bg-card border border-card-border rounded-2xl overflow-hidden shadow-xs">
          <Table
            rowKey="orderId"
            loading={loading}
            dataSource={orders}
            columns={columns}
            scroll={{ x: 820 }}
            pagination={{
              pageSize: 15,
              showSizeChanger: true,
              pageSizeOptions: ["15", "30", "50"],
              showTotal: (total) => (
                <span className="font-mono text-xs text-text-sub">
                  Total {total} orders
                </span>
              ),
            }}
            onRow={(record) => ({
              onClick: () => onSelectOrder(record),
              className: "cursor-pointer",
            })}
            locale={{
              emptyText: (
                <div className="py-12 text-center space-y-2">
                  <IconTruck size={36} className="mx-auto text-border-strong" />
                  <p className="font-mono text-xs font-bold uppercase tracking-wider text-text-main m-0">
                    No Website Orders Found
                  </p>
                  <p className="text-xs text-text-muted m-0">
                    Try expanding the date range to <strong>This Month</strong> or switching status.
                  </p>
                </div>
              ),
            }}
          />
        </div>

        {/* Mobile Card View (< md) */}
        <div className="md:hidden space-y-2.5">
          {loading ? (
            <div className="bg-card border border-card-border rounded-2xl p-8 text-center text-xs font-mono text-text-sub">
              Loading orders...
            </div>
          ) : orders.length === 0 ? (
            <div className="bg-card border border-card-border rounded-2xl p-8 text-center space-y-2">
              <IconTruck size={32} className="mx-auto text-border-strong" />
              <p className="font-mono text-xs font-bold uppercase tracking-wider text-text-main m-0">
                No Website Orders Found
              </p>
              <p className="text-xs text-text-muted m-0">
                Switch date range to <strong>This Month</strong> or change status above.
              </p>
            </div>
          ) : (
            orders.map((order) => {
              const { isFeePrepaid, codBalanceDue } = getOrderFinancialSummary(order);
              const { isReadOnlyAfterShipping } = getOrderStageFlags(order.status);
              return (
                <button
                  key={order.orderId}
                  type="button"
                  onClick={() => onSelectOrder(order)}
                  className="w-full text-left bg-card border border-card-border rounded-2xl p-3.5 shadow-xs hover:border-brand transition-colors cursor-pointer space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-mono font-extrabold text-xs text-text-main block">
                        #{order.orderId?.toUpperCase()}
                      </span>
                      <span className="text-[10px] font-mono text-text-muted">
                        {formatSLDate(order.createdAt)}
                      </span>
                    </div>
                    <OrderStatusBadge status={order.status} />
                  </div>

                  <div className="flex items-end justify-between gap-2 pt-2 border-t border-card-border/70">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-text-main truncate m-0">
                        {order.customer?.name || order.customer?.shippingName || "Guest"}
                      </p>
                      <p className="text-[11px] font-mono text-text-sub m-0">
                        {order.customer?.phone || order.customer?.shippingPhone || "No phone"} •{" "}
                        {order.items?.length || 0} items
                      </p>
                      {(order.customer?.shippingCity ||
                        order.deliveryAddress?.city ||
                        order.customer?.city) && (
                        <p className="text-[10px] text-text-muted truncate m-0">
                          {order.customer?.shippingCity ||
                            order.deliveryAddress?.city ||
                            order.customer?.city}
                        </p>
                      )}
                    </div>
                    <div className="text-right shrink-0">
                      <span className="font-mono font-black text-xs text-emerald-700 block">
                        {formatLKR(order.total)}
                      </span>
                      {isFeePrepaid && codBalanceDue > 0 && (
                        <span className="font-mono text-[10px] font-bold text-amber-800 block">
                          COD Due: {formatLKR(codBalanceDue)}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-[10px] font-mono pt-1">
                    <PaymentStatusBadge status={order.paymentStatus} />
                    <span className="font-bold uppercase tracking-wider text-brand inline-flex items-center gap-1">
                      {isReadOnlyAfterShipping ? "View (Read Only)" : "Load Full Process"}
                      <IconChevronRight size={13} />
                    </span>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
