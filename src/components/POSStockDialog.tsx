import React, { useEffect, useState } from "react";
import { Modal, Select, Spin, Button } from "antd";
import { usePOS } from "../context/POSContext";
import { usePOSAuth } from "@/context/POSAuthContext";
import toast from "react-hot-toast";
import { IconLogout, IconAlertTriangle, IconRefresh, IconBuilding } from "@tabler/icons-react";
import { POS_FULLSCREEN_MODAL_PROPS } from "./fullscreenModalProps";

export default function POSStockDialog() {
  const { logout } = usePOSAuth();
  const {
    stocks,
    selectedStockId,
    showStockDialog,
    isStocksLoading,
    loadStocks,
    selectStock,
    loadProducts,
    closeStockDialog,
  } = usePOS();

  const [loggingOut, setLoggingOut] = useState(false);

  // Fetch stocks if dialog is opened and list is empty
  useEffect(() => {
    if (showStockDialog && stocks.length === 0 && !isStocksLoading) {
      loadStocks();
    }
  }, [showStockDialog, stocks.length, isStocksLoading, loadStocks]);

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await logout();
      closeStockDialog();
      toast.success("Logged out successfully");
    } catch (err: any) {
      console.error("Logout error:", err);
      toast.error("Failed to log out");
    } finally {
      setLoggingOut(false);
    }
  };

  const handleConfirm = () => {
    if (!selectedStockId) {
      toast.error("Please select a stock location");
      return;
    }

    // Save to localStorage
    if (typeof window !== "undefined") {
      window.localStorage.setItem("neverbePOSStockId", selectedStockId);
    }

    // Fetch products for selected stock
    loadProducts(selectedStockId);
    closeStockDialog();
    toast.success("Stock location selected");
  };

  const handleChange = (value: string) => {
    selectStock(value);
  };

  return (
    <>
      <Modal
        {...POS_FULLSCREEN_MODAL_PROPS}
        open={showStockDialog}
        closable={false}
        mask={{ closable: false }}
        keyboard={false}
        footer={null}
      >
        {/* Header */}
        <div className="border-b border-white/15 bg-brand text-[#f7f6f2] px-4 py-4 sm:px-6 sm:py-5 shrink-0">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-white/75 block mb-1 font-mono">
                LOCATION CHECKPOINT
              </span>
              <h2 className="text-lg sm:text-xl font-bold text-[#f7f6f2] tracking-tight leading-tight m-0 font-display">
                Select Stock Location
              </h2>
              <p className="text-xs text-white/75 mt-1 font-medium m-0">
                Choose the store or warehouse terminal to load inventory from.
              </p>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] bg-white/12 hover:bg-red-600 text-[#f7f6f2] hover:text-white transition-colors duration-200 text-[10px] font-bold uppercase tracking-wider font-mono cursor-pointer shrink-0 border border-white/20 hover:border-red-600"
              title="Sign out of current account"
            >
              <IconLogout size={14} />
              <span>Log Out</span>
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 min-h-0 overflow-y-auto bg-canvas p-4 sm:p-8">
          <div className="max-w-4xl mx-auto w-full bg-card border border-card-border rounded-2xl p-4 sm:p-6 shadow-xs">
          {isStocksLoading ? (
            <div className="flex flex-col justify-center items-center py-16">
              <Spin size="large" />
              <p className="mt-3 text-[11px] font-bold uppercase tracking-wider text-text-muted font-mono">
                Loading Locations...
              </p>
            </div>
          ) : stocks.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 px-2 text-center">
              <div className="w-12 h-12 rounded-2xl bg-red-50 text-red-600 border border-red-200 flex items-center justify-center mb-3">
                <IconAlertTriangle size={24} />
              </div>
              <p className="text-xs font-bold uppercase tracking-wider text-text-main font-mono">
                No Stock Locations Available
              </p>
              <p className="text-[11px] text-text-sub mt-1 max-w-[280px] leading-relaxed">
                Unable to load locations. Your account may not be authorized for POS or session has expired.
              </p>
              <div className="flex items-center gap-2 mt-5 w-full justify-center">
                <Button
                  icon={<IconRefresh size={14} />}
                  onClick={() => loadStocks()}
                  className="font-bold text-xs uppercase tracking-wider rounded-[10px] h-10 px-4"
                >
                  Retry
                </Button>
                <Button
                  danger
                  type="primary"
                  icon={<IconLogout size={14} />}
                  onClick={handleLogout}
                  loading={loggingOut}
                  className="font-bold text-xs uppercase tracking-wider rounded-[10px] h-10 px-5 !bg-red-600 hover:!bg-red-700"
                >
                  Log Out
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-bold text-text-sub uppercase tracking-[0.15em] font-mono">
                  Available Terminal Locations
                </label>
                <span className="text-[10px] font-bold text-text-muted font-mono">
                  {stocks.length} {stocks.length === 1 ? "location" : "locations"}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {stocks.map((stock) => {
                  const isSelected = selectedStockId === stock.id;
                  return (
                    <div
                      key={stock.id}
                      onClick={() => handleChange(stock.id)}
                      className={`p-4 rounded-2xl border-2 transition-colors cursor-pointer flex items-center gap-3.5 ${
                        isSelected
                          ? "border-brand bg-brand text-white shadow-sm"
                          : "border-card-border hover:border-brand bg-card text-text-main"
                      }`}
                    >
                      <div
                        className={`w-10 h-10 rounded-[10px] flex items-center justify-center shrink-0 transition-colors ${
                          isSelected ? "bg-brand-hover text-white" : "bg-surface text-text-sub border border-card-border"
                        }`}
                      >
                        <IconBuilding size={20} />
                      </div>
                      <div className="min-w-0">
                        <p
                          className={`font-bold text-xs uppercase tracking-wider truncate m-0 ${
                            isSelected ? "text-white" : "text-text-main"
                          }`}
                        >
                          {stock.label || stock.name}
                        </p>
                        <p
                          className={`text-[10px] font-bold font-mono mt-0.5 truncate m-0 ${
                            isSelected ? "text-emerald-200" : "text-text-muted"
                          }`}
                        >
                          ID: {stock.id}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-col-reverse sm:flex-row justify-between sm:items-center gap-2.5 px-4 py-3.5 sm:px-6 sm:py-4 border-t border-card-border bg-surface shrink-0">
          <Button
            type="text"
            danger
            icon={<IconLogout size={15} />}
            onClick={handleLogout}
            loading={loggingOut}
            className="font-bold text-[11px] uppercase tracking-wider rounded-[10px] hover:bg-red-50 text-red-600 w-full sm:w-auto"
          >
            Log Out
          </Button>
          <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-2">
            {selectedStockId && (
              <Button
                onClick={closeStockDialog}
                className="font-bold h-10 sm:h-11 px-5 rounded-[10px] border-border-strong text-text-sub hover:text-text-main hover:bg-panel text-xs uppercase tracking-wider w-full sm:w-auto"
              >
                Cancel
              </Button>
            )}
            <Button
              type="primary"
              onClick={handleConfirm}
              disabled={!selectedStockId || isStocksLoading || stocks.length === 0}
              className="font-bold h-10 sm:h-11 px-6 rounded-[10px] text-xs uppercase tracking-widest text-white !bg-brand hover:!bg-brand-hover disabled:!bg-panel disabled:!text-text-muted transition-colors w-full sm:w-auto font-mono"
            >
              Confirm Location
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
}
