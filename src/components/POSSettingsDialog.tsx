import React, { useState } from "react";
import { Modal, Button } from "antd";
import {
  IconX,
  IconLogout,
  IconBuilding,
  IconUser,
  IconRefresh,
  IconChevronRight,
} from "@tabler/icons-react";
import { usePOS } from "../context/POSContext";
import { usePOSAuth } from "@/context/POSAuthContext";
import { POS_FULLSCREEN_MODAL_PROPS } from "./fullscreenModalProps";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import POSCredentialVerifyAndRequestAuthorizeForm from "./POSCredentialVerifyAndRequestAuthorizeForm";

interface POSSettingsDialogProps {
  open: boolean;
  onClose: () => void;
}

export default function POSSettingsDialog({
  open,
  onClose,
}: POSSettingsDialogProps) {
  const navigate = useNavigate();
  const { currentUser, logout } = usePOSAuth();
  const {
    selectedStockId,
    stocks,
    openStockDialog,
    loadCart,
    loadProducts,
    loadPromotions,
  } = usePOS();

  const [verifyOpen, setVerifyOpen] = useState(false);

  const currentStock = stocks.find((s) => s.id === selectedStockId);

  const handleChangeStock = () => {
    const hasInitialSetup =
      typeof window !== "undefined" && !!window.localStorage.getItem("neverbePOSStockId");
    if (!hasInitialSetup) {
      openStockDialog();
      onClose();
      return;
    }
    setVerifyOpen(true);
  };

  const handleRefreshData = () => {
    void loadPromotions();
    if (selectedStockId) {
      loadCart();
      loadProducts(selectedStockId);
      toast.success("Data refreshed");
    }
    onClose();
  };

  const handleLogout = async () => {
    try {
      await logout();
      navigate("/", { replace: true });
      toast.success("Logged out successfully");
    } catch {
      toast.error("Failed to logout");
    }
  };

  return (
    <>
      <Modal
        {...POS_FULLSCREEN_MODAL_PROPS}
        open={open}
        onCancel={onClose}
        footer={null}
        closeIcon={null}
      >
        {/* Header */}
        <div className="flex justify-between items-center gap-3 px-4 py-4 sm:px-6 sm:py-5 border-b border-white/15 bg-brand text-[#f7f6f2] shrink-0">
          <div className="min-w-0">
            <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-white/75 block mb-0.5 font-mono truncate">
              TERMINAL CONTROL
            </span>
            <h2 className="text-lg sm:text-xl font-bold text-[#f7f6f2] tracking-tight leading-tight m-0 truncate font-display">
              POS Settings
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="flex items-center justify-center w-8 h-8 rounded-full text-white/75 hover:text-white hover:bg-white/12 transition-colors cursor-pointer shrink-0 border-none bg-transparent"
          >
            <IconX size={20} />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 min-h-0 overflow-y-auto bg-canvas p-3.5 sm:p-8">
          <div className="max-w-4xl mx-auto w-full bg-card border border-card-border rounded-2xl overflow-hidden shadow-xs">
          {/* Operator & Stock Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 p-3.5 sm:p-6 bg-surface border-b border-card-border">
            <div className="flex items-center gap-3 p-3 sm:p-4 rounded-2xl bg-card border border-card-border shadow-xs min-w-0">
              <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-[10px] bg-panel flex items-center justify-center text-text-main shrink-0">
                <IconUser size={18} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[10px] font-bold uppercase tracking-wider text-text-muted font-mono m-0">
                  Active Operator
                </p>
                <p className="text-xs font-bold text-text-main truncate m-0 mt-0.5">
                  {currentUser?.email || "Unknown"}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 p-3 sm:p-4 rounded-2xl bg-card border border-card-border shadow-xs min-w-0">
              <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-[10px] bg-panel flex items-center justify-center text-brand shrink-0">
                <IconBuilding size={18} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[10px] font-bold uppercase tracking-wider text-text-muted font-mono m-0">
                  Assigned Stock
                </p>
                <p className="text-xs font-bold text-text-main uppercase truncate m-0 mt-0.5 font-mono">
                  {currentStock?.label || currentStock?.name || "Not selected"}
                </p>
              </div>
            </div>
          </div>

          {/* Action Items */}
          <div className="p-3.5 sm:p-6 space-y-2.5 sm:space-y-3">
            <div
              onClick={handleChangeStock}
              className="flex items-center justify-between gap-3 p-3 sm:p-4 rounded-2xl border border-card-border bg-card hover:border-brand hover:shadow-xs transition-colors cursor-pointer group"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-[10px] bg-surface flex items-center justify-center text-text-sub group-hover:bg-brand group-hover:text-white transition-colors shrink-0">
                  <IconBuilding size={18} />
                </div>
                <div className="min-w-0">
                  <p className="font-bold text-xs uppercase tracking-wider text-text-main m-0 font-mono">
                    Change Stock Location
                  </p>
                  <p className="text-[11px] text-text-sub font-medium m-0 mt-0.5 leading-snug">
                    Switch active terminal inventory location & store cache
                  </p>
                </div>
              </div>
              <IconChevronRight size={18} className="text-text-muted group-hover:text-brand transition-colors shrink-0" />
            </div>

            <div
              onClick={handleRefreshData}
              className="flex items-center justify-between gap-3 p-3 sm:p-4 rounded-2xl border border-card-border bg-card hover:border-brand hover:shadow-xs transition-colors cursor-pointer group"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-[10px] bg-surface flex items-center justify-center text-text-sub group-hover:bg-brand group-hover:text-white transition-colors shrink-0">
                  <IconRefresh size={18} />
                </div>
                <div className="min-w-0">
                  <p className="font-bold text-xs uppercase tracking-wider text-text-main m-0 font-mono">
                    Refresh System Data
                  </p>
                  <p className="text-[11px] text-text-sub font-medium m-0 mt-0.5 leading-snug">
                    Force reload local catalog, inventory counts & promo rules
                  </p>
                </div>
              </div>
              <IconChevronRight size={18} className="text-text-muted group-hover:text-brand transition-colors shrink-0" />
            </div>

            <div
              onClick={handleLogout}
              className="flex items-center justify-between gap-3 p-3 sm:p-4 rounded-2xl border border-red-200 bg-red-50/50 hover:bg-red-50 hover:border-red-400 transition-colors cursor-pointer group"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-[10px] bg-red-100 text-red-600 flex items-center justify-center group-hover:bg-red-600 group-hover:text-white transition-colors shrink-0">
                  <IconLogout size={18} />
                </div>
                <div className="min-w-0">
                  <p className="font-bold text-xs uppercase tracking-wider text-red-700 m-0 font-mono">
                    Sign Out of Terminal
                  </p>
                  <p className="text-[11px] text-red-600/80 font-medium m-0 mt-0.5 leading-snug">
                    Securely end cashier shift session
                  </p>
                </div>
              </div>
              <IconChevronRight size={18} className="text-red-400 group-hover:text-red-600 transition-colors shrink-0" />
            </div>
          </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 py-3 sm:px-6 sm:py-4 border-t border-card-border bg-surface flex items-center justify-between gap-2 shrink-0">
          <span className="text-[11px] font-mono font-bold text-text-muted">
            neverbe. POS v{__APP_VERSION__}
          </span>
          <Button
            onClick={onClose}
            className="font-bold h-10 sm:h-11 px-6 sm:px-8 rounded-[10px] text-text-sub hover:text-text-main hover:bg-panel border-border-strong text-xs uppercase tracking-wider shrink-0"
          >
            Close
          </Button>
        </div>
      </Modal>

      <POSCredentialVerifyAndRequestAuthorizeForm
        open={verifyOpen}
        onCancel={() => setVerifyOpen(false)}
        onSuccess={() => {
          setVerifyOpen(false);
          openStockDialog();
          onClose();
        }}
        title="Verify Location Change"
        description="Changing stock location requires security clearance. Please enter your password."
        requiredPermission="change_pos_location"
      />
    </>
  );
}
