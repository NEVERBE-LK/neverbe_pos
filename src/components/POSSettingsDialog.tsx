import React, { useState, useEffect, useCallback } from "react";
import { Modal, Button, Select, Input, InputNumber, Switch, Segmented, Tag } from "antd";
import {
  IconX,
  IconLogout,
  IconBuilding,
  IconUser,
  IconRefresh,
  IconChevronRight,
  IconPrinter,
  IconCash,
} from "@tabler/icons-react";
import { usePOS } from "../context/POSContext";
import { usePOSAuth } from "@/context/POSAuthContext";
import { POS_FULLSCREEN_MODAL_PROPS } from "./fullscreenModalProps";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import POSCredentialVerifyAndRequestAuthorizeForm from "./POSCredentialVerifyAndRequestAuthorizeForm";
import {
  PrinterInfo,
  PrinterSettings,
  getPrinterSettings,
  isTauriApp,
  openCashDrawerDirect,
  printTestReceipt,
  savePrinterSettings,
  syncAutoDetectedPrinterInBackground,
} from "@/lib/printer";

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
  const desktopMode = isTauriApp();
  const [printerSettings, setPrinterSettings] = useState<PrinterSettings>(() =>
    getPrinterSettings(),
  );
  const [systemPrinters, setSystemPrinters] = useState<PrinterInfo[]>([]);
  const [printersLoading, setPrintersLoading] = useState(false);
  const [testingPrint, setTestingPrint] = useState(false);
  const [openingDrawer, setOpeningDrawer] = useState(false);

  const runBackgroundDetect = useCallback(async () => {
    if (!isTauriApp()) return;
    setPrintersLoading(true);
    try {
      const detected = await syncAutoDetectedPrinterInBackground();
      if (detected?.printers) {
        setSystemPrinters(detected.printers);
      }
      setPrinterSettings(getPrinterSettings());
    } finally {
      setPrintersLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setPrinterSettings(getPrinterSettings());
    void runBackgroundDetect();
  }, [open, runBackgroundDetect]);

  // Automatically re-probe LAN thermal printer when host/port changes while settings is open
  useEffect(() => {
    if (
      !open ||
      !desktopMode ||
      printerSettings.connectionType !== "network" ||
      !printerSettings.autoDetect ||
      !printerSettings.networkHost.trim()
    ) {
      return;
    }
    const timer = window.setTimeout(() => {
      void runBackgroundDetect();
    }, 600);
    return () => window.clearTimeout(timer);
  }, [
    open,
    desktopMode,
    printerSettings.connectionType,
    printerSettings.autoDetect,
    printerSettings.networkHost,
    printerSettings.networkPort,
    runBackgroundDetect,
  ]);

  const updatePrinterSettings = (patch: Partial<PrinterSettings>) => {
    setPrinterSettings((prev) => {
      const next = savePrinterSettings({ ...prev, ...patch });
      return next;
    });
  };

  const handleTestPrint = async () => {
    if (!desktopMode) return;
    setTestingPrint(true);
    try {
      await printTestReceipt(printerSettings);
      toast.success("Test receipt sent to printer!");
    } catch (err: any) {
      toast.error(err?.message || String(err) || "Failed to print test receipt");
    } finally {
      setTestingPrint(false);
    }
  };

  const handleOpenDrawer = async () => {
    if (!desktopMode) return;
    setOpeningDrawer(true);
    try {
      await openCashDrawerDirect(printerSettings);
      toast.success("Cash drawer pulse sent!");
    } catch (err: any) {
      toast.error(err?.message || String(err) || "Failed to open cash drawer");
    } finally {
      setOpeningDrawer(false);
    }
  };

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

            {/* Thermal Printer & Hardware */}
            <div className="p-3.5 sm:p-5 rounded-2xl border border-card-border bg-surface space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-[10px] bg-card border border-card-border flex items-center justify-center text-brand shrink-0">
                    <IconPrinter size={18} />
                  </div>
                  <div className="min-w-0">
                    <p className="font-bold text-xs uppercase tracking-wider text-text-main m-0 font-mono">
                      Thermal Printer &amp; Hardware
                    </p>
                    <p className="text-[11px] text-text-sub font-medium m-0 mt-0.5 leading-snug">
                      Configure silent ESC/POS receipt printing &amp; cash drawer
                    </p>
                  </div>
                </div>
                <Tag color={desktopMode ? "green" : "default"} className="m-0 font-mono text-[10px] uppercase">
                  {desktopMode ? "Desktop Direct Print Active" : "Browser Fallback (PDF)"}
                </Tag>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-text-muted font-mono">
                    Connection Mode
                  </span>
                  <Segmented
                    block
                    value={printerSettings.connectionType}
                    options={[
                      { label: "System Printer", value: "system" },
                      { label: "LAN TCP (:9100)", value: "network" },
                    ]}
                    onChange={(val) =>
                      updatePrinterSettings({
                        connectionType: val as "system" | "network",
                      })
                    }
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-text-muted font-mono">
                    Paper Width &amp; Copies
                  </span>
                  <div className="flex items-center gap-2">
                    <Segmented
                      className="flex-1"
                      block
                      value={
                        printerSettings.paperWidthMm === 112
                          ? 112
                          : printerSettings.paperWidthMm === 80
                            ? 80
                            : printerSettings.paperWidthMm === 58
                              ? 58
                              : printerSettings.paperWidthMm
                      }
                      options={[
                        { label: "58mm", value: 58 },
                        { label: "80mm", value: 80 },
                        { label: "112mm", value: 112 },
                        ...(![58, 80, 112].includes(printerSettings.paperWidthMm)
                          ? [
                              {
                                label: `${printerSettings.paperWidthMm}mm`,
                                value: printerSettings.paperWidthMm,
                              },
                            ]
                          : []),
                      ]}
                      onChange={(val) =>
                        updatePrinterSettings({
                          paperWidthMm: Number(val),
                          autoDetect: false,
                        })
                      }
                    />
                    <InputNumber
                      min={1}
                      max={3}
                      value={printerSettings.copies}
                      onChange={(val) =>
                        updatePrinterSettings({ copies: Number(val || 1) })
                      }
                      className="w-20"
                      addonAfter="x"
                    />
                  </div>
                </div>
              </div>

              {printerSettings.connectionType === "system" ? (
                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-text-muted font-mono">
                      Target OS Printer
                    </span>
                    {desktopMode && printerSettings.detectionSource && (
                      <span className="text-[10px] font-mono text-brand truncate">
                        {printerSettings.detectionSource}
                      </span>
                    )}
                  </div>
                  <Select
                    value={printerSettings.printerName}
                    onChange={(val) =>
                      updatePrinterSettings({
                        printerName: val,
                        autoDetect: false,
                      })
                    }
                    disabled={!desktopMode}
                    loading={printersLoading}
                    options={[
                      { value: "", label: "OS Default Printer" },
                      ...systemPrinters.map((p) => {
                        const tags: string[] = [];
                        if (p.isThermal) tags.push("Thermal");
                        if (p.detectedPaperWidthMm) tags.push(`${p.detectedPaperWidthMm}mm`);
                        if (p.detectedAutoCutter === true) tags.push("Auto-Cut");
                        if (p.isDefault) tags.push("Default");
                        return {
                          value: p.name,
                          label: tags.length ? `${p.name} (${tags.join(" · ")})` : p.name,
                        };
                      }),
                    ]}
                  />
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div className="sm:col-span-2 flex flex-col gap-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-text-muted font-mono">
                      Printer IP / Hostname
                    </span>
                    <Input
                      placeholder="e.g. 192.168.1.200"
                      value={printerSettings.networkHost}
                      onChange={(e) =>
                        updatePrinterSettings({ networkHost: e.target.value })
                      }
                      className="font-mono"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-text-muted font-mono">
                      Raw Port
                    </span>
                    <InputNumber
                      min={1}
                      max={65535}
                      value={printerSettings.networkPort}
                      onChange={(val) =>
                        updatePrinterSettings({ networkPort: Number(val || 9100) })
                      }
                      className="w-full font-mono"
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                <div className="flex items-center justify-between px-3 py-2.5 rounded-xl bg-card border border-card-border sm:col-span-2">
                  <div>
                    <span className="text-xs font-semibold text-text-main block">
                      Auto-detect thermal printer, paper size &amp; cutter
                    </span>
                    <span className="text-[10px] text-text-muted font-mono">
                      Runs silently in the background on startup &amp; device changes
                    </span>
                  </div>
                  <Switch
                    checked={printerSettings.autoDetect}
                    onChange={(checked) => {
                      updatePrinterSettings({ autoDetect: checked });
                      if (checked) {
                        void runBackgroundDetect();
                      }
                    }}
                    className={printerSettings.autoDetect ? "!bg-brand" : "!bg-border-strong"}
                  />
                </div>
                <div className="flex items-center justify-between px-3 py-2.5 rounded-xl bg-card border border-card-border">
                  <span className="text-xs font-semibold text-text-main">
                    Auto-print on checkout
                  </span>
                  <Switch
                    checked={printerSettings.autoPrintOnCheckout}
                    onChange={(checked) =>
                      updatePrinterSettings({ autoPrintOnCheckout: checked })
                    }
                    className={printerSettings.autoPrintOnCheckout ? "!bg-brand" : "!bg-border-strong"}
                  />
                </div>
                <div className="flex items-center justify-between px-3 py-2.5 rounded-xl bg-card border border-card-border">
                  <span className="text-xs font-semibold text-text-main">
                    Auto-cut receipt paper
                  </span>
                  <Switch
                    checked={printerSettings.autoCut}
                    onChange={(checked) =>
                      updatePrinterSettings({
                        autoCut: checked,
                        autoDetect: false,
                      })
                    }
                    className={printerSettings.autoCut ? "!bg-brand" : "!bg-border-strong"}
                  />
                </div>
                <div className="flex items-center justify-between px-3 py-2.5 rounded-xl bg-card border border-card-border">
                  <span className="text-xs font-semibold text-text-main">
                    Print store logo
                  </span>
                  <Switch
                    checked={printerSettings.printLogo}
                    onChange={(checked) =>
                      updatePrinterSettings({ printLogo: checked })
                    }
                    className={printerSettings.printLogo ? "!bg-brand" : "!bg-border-strong"}
                  />
                </div>
                <div className="flex items-center justify-between px-3 py-2.5 rounded-xl bg-card border border-card-border">
                  <span className="text-xs font-semibold text-text-main">
                    Open drawer on initial print
                  </span>
                  <Switch
                    checked={printerSettings.openCashDrawerOnCash}
                    onChange={(checked) =>
                      updatePrinterSettings({ openCashDrawerOnCash: checked })
                    }
                    className={printerSettings.openCashDrawerOnCash ? "!bg-brand" : "!bg-border-strong"}
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                <Button
                  type="primary"
                  icon={<IconPrinter size={16} />}
                  loading={testingPrint}
                  disabled={!desktopMode}
                  onClick={() => void handleTestPrint()}
                  className="rounded-[10px] font-bold text-xs uppercase tracking-wider text-white !bg-brand hover:!bg-brand-hover disabled:!bg-panel disabled:!text-text-muted font-mono"
                >
                  Test Print
                </Button>
                <Button
                  icon={<IconCash size={16} />}
                  loading={openingDrawer}
                  disabled={!desktopMode}
                  onClick={() => void handleOpenDrawer()}
                  className="rounded-[10px] font-bold text-xs uppercase tracking-wider border-card-border text-text-main font-mono"
                >
                  Open Cash Drawer
                </Button>
              </div>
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
