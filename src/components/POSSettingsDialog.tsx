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
  const { selectedStockId, stocks, openStockDialog, loadCart, loadProducts } =
    usePOS();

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
        open={open}
        onCancel={onClose}
        width="min(640px, calc(100vw - 16px))"
        centered
        footer={null}
        closeIcon={null}
        styles={{ body: { padding: 0 } }}
        className="pos-modal"
      >
        {/* Header */}
        <div className="flex justify-between items-center gap-3 px-4 py-4 sm:px-6 sm:py-5 border-b border-neutral-800 bg-neutral-950 text-white">
          <div className="min-w-0">
            <span className="text-[10px] font-black uppercase tracking-[0.2em] text-neutral-400 block mb-0.5 font-mono truncate">
              TERMINAL CONTROL
            </span>
            <h2 className="text-lg sm:text-xl font-black text-white tracking-tight leading-tight m-0 truncate">
              POS Settings
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="flex items-center justify-center w-8 h-8 rounded-full text-neutral-400 hover:text-white hover:bg-neutral-800 transition-all cursor-pointer shrink-0 border-none bg-transparent"
          >
            <IconX size={20} />
          </button>
        </div>

        {/* Content */}
        <div className="max-h-[75dvh] overflow-y-auto">
          {/* Operator & Stock Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 p-3.5 sm:p-6 bg-neutral-50/70 border-b border-neutral-100">
            <div className="flex items-center gap-3 p-3 sm:p-4 rounded-2xl bg-white border border-neutral-200/80 shadow-xs min-w-0">
              <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-neutral-100 flex items-center justify-center text-neutral-800 shrink-0">
                <IconUser size={18} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[10px] font-black uppercase tracking-wider text-neutral-400 font-mono m-0">
                  Active Operator
                </p>
                <p className="text-xs font-bold text-neutral-900 truncate m-0 mt-0.5">
                  {currentUser?.email || "Unknown"}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 p-3 sm:p-4 rounded-2xl bg-white border border-neutral-200/80 shadow-xs min-w-0">
              <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-neutral-100 flex items-center justify-center text-neutral-800 shrink-0">
                <IconBuilding size={18} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[10px] font-black uppercase tracking-wider text-neutral-400 font-mono m-0">
                  Assigned Stock
                </p>
                <p className="text-xs font-black text-neutral-900 uppercase truncate m-0 mt-0.5">
                  {currentStock?.label || currentStock?.name || "Not selected"}
                </p>
              </div>
            </div>
          </div>

          {/* Action Items */}
          <div className="p-3.5 sm:p-6 space-y-2.5 sm:space-y-3">
            <div
              onClick={handleChangeStock}
              className="flex items-center justify-between gap-3 p-3 sm:p-4 rounded-2xl border border-[#e3dfd5] bg-white hover:border-[#183d2b] hover:shadow-xs transition-colors cursor-pointer group"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[#f4f3ef] flex items-center justify-center text-[#111210] group-hover:bg-[#183d2b] group-hover:text-white transition-colors shrink-0">
                  <IconBuilding size={18} />
                </div>
                <div className="min-w-0">
                  <p className="font-black text-xs uppercase tracking-wider text-neutral-900 m-0">
                    Change Stock Location
                  </p>
                  <p className="text-[11px] text-neutral-500 font-medium m-0 mt-0.5 leading-snug">
                    Switch active terminal inventory location & store cache
                  </p>
                </div>
              </div>
              <IconChevronRight size={18} className="text-neutral-400 group-hover:text-black transition-colors shrink-0" />
            </div>

            <div
              onClick={handleRefreshData}
              className="flex items-center justify-between gap-3 p-3 sm:p-4 rounded-2xl border border-[#e3dfd5] bg-white hover:border-[#183d2b] hover:shadow-xs transition-colors cursor-pointer group"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[#f4f3ef] flex items-center justify-center text-[#111210] group-hover:bg-[#183d2b] group-hover:text-white transition-colors shrink-0">
                  <IconRefresh size={18} />
                </div>
                <div className="min-w-0">
                  <p className="font-black text-xs uppercase tracking-wider text-neutral-900 m-0">
                    Refresh System Data
                  </p>
                  <p className="text-[11px] text-neutral-500 font-medium m-0 mt-0.5 leading-snug">
                    Force reload local catalog, inventory counts & promo rules
                  </p>
                </div>
              </div>
              <IconChevronRight size={18} className="text-neutral-400 group-hover:text-black transition-colors shrink-0" />
            </div>

            <div
              onClick={handleLogout}
              className="flex items-center justify-between gap-3 p-3 sm:p-4 rounded-2xl border border-red-200/80 bg-red-50/40 hover:bg-red-50 hover:border-red-400 transition-all cursor-pointer group"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-red-100 text-red-600 flex items-center justify-center group-hover:bg-red-600 group-hover:text-white transition-all shrink-0">
                  <IconLogout size={18} />
                </div>
                <div className="min-w-0">
                  <p className="font-black text-xs uppercase tracking-wider text-red-600 m-0">
                    Sign Out of Terminal
                  </p>
                  <p className="text-[11px] text-red-500/80 font-medium m-0 mt-0.5 leading-snug">
                    Securely end cashier shift session
                  </p>
                </div>
              </div>
              <IconChevronRight size={18} className="text-red-400 group-hover:text-red-600 transition-colors shrink-0" />
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 py-3 sm:px-6 sm:py-4 border-t border-neutral-100 bg-neutral-50/50 flex items-center justify-between gap-2">
          <span className="text-[11px] font-mono font-bold text-neutral-400">
            neverbe. POS v{__APP_VERSION__}
          </span>
          <Button
            onClick={onClose}
            className="font-black h-10 sm:h-11 px-6 sm:px-8 rounded-xl text-neutral-700 hover:bg-neutral-200/70 border-transparent text-xs uppercase tracking-wider shrink-0"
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
