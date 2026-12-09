import React from "react";

export const OrderStatusBadge: React.FC<{ status?: string | null }> = ({ status }) => {
  const normalized = (status || "").trim().toLowerCase();
  switch (normalized) {
    case "processing":
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-amber-500/12 text-amber-700 border border-amber-500/25 whitespace-nowrap font-mono">
          <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
          Processing
        </span>
      );
    case "pending":
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-blue-50 text-blue-700 border border-blue-200 whitespace-nowrap font-mono">
          <span className="w-1.5 h-1.5 rounded-full bg-blue-600 shrink-0" />
          Pending
        </span>
      );
    case "shipped":
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-emerald-50 text-emerald-700 border border-emerald-200/80 whitespace-nowrap font-mono">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 shrink-0" />
          Shipped
        </span>
      );
    case "delivered":
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-teal-50 text-teal-800 border border-teal-200 whitespace-nowrap font-mono">
          <span className="w-1.5 h-1.5 rounded-full bg-teal-600 shrink-0" />
          Delivered
        </span>
      );
    case "completed":
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-brand text-white whitespace-nowrap font-mono">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-300 shrink-0" />
          Completed
        </span>
      );
    case "cancelled":
    case "returned":
    case "refused (rto)":
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-rose-50 text-rose-700 border border-rose-200 whitespace-nowrap font-mono">
          <span className="w-1.5 h-1.5 rounded-full bg-rose-600 shrink-0" />
          {status}
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-panel text-text-sub border border-card-border whitespace-nowrap font-mono">
          {status || "Unknown"}
        </span>
      );
  }
};

export const PaymentStatusBadge: React.FC<{ status?: string | null }> = ({ status }) => {
  const paid = (status || "").trim().toLowerCase() === "paid";
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider font-mono whitespace-nowrap ${
        paid
          ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
          : "bg-amber-50 text-amber-800 border border-amber-200"
      }`}
    >
      {status || "Pending"}
    </span>
  );
};
