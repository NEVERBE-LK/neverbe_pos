import React, { useState, useEffect, useCallback, useRef } from "react";
import { Input, Modal, Tooltip, type InputRef } from "antd";
import {
  IconSearch,
  IconReceipt,
  IconSettings,
  IconArrowsExchange,
  IconLogout,
  IconCash,
  IconMapPin,
  IconTruck,
  IconBell,
  IconCashRegister,
  IconCamera,
  IconPhoto,
  IconX,
} from "@tabler/icons-react";
import { usePOS } from "../context/POSContext";
import POSInvoiceDialog from "./POSInvoiceDialog";
import POSSettingsDialog from "./POSSettingsDialog";
import POSExchangeDialog from "./POSExchangeDialog";
import POSPettyCashDialog from "./POSPettyCashDialog";
import POSOnlineOrdersDialog from "./POSOnlineOrdersDialog";
import POSNotificationDrawer from "./POSNotificationDrawer";
import { usePOSNotifications } from "../hooks/usePOSNotifications";
import { usePOSKeyboardShortcuts } from "../hooks/usePOSKeyboardShortcuts";
import { isTauriApp, openCashDrawerDirect } from "@/lib/printer";
import { getPOSUserPermissions, getPOSUserRole } from "@/lib/authToken";
import { usePOSAuth } from "@/context/POSAuthContext";
import api from "@/lib/api";
import toast from "react-hot-toast";
import POSCredentialVerifyAndRequestAuthorizeForm from "./POSCredentialVerifyAndRequestAuthorizeForm";
import BrandLogo from "./BrandLogo";
import { getCurrentSLMonthBounds } from "../utils/date";

export default function POSHero() {
  const {
    selectedStockId,
    stocks,
    items,
    openStockDialog,
    openPaymentDialog,
    searchProducts,
    searchProductsByImage,
    clearImageSearch,
    imageSearchPreviewUrl,
    isProductsLoading,
    loadProducts,
    isOnline,
    offlineQueue,
  } = usePOS();

  const { currentUser, logout } = usePOSAuth();
  const currentStock = stocks?.find?.((s) => s.id === selectedStockId);

  const searchInputRef = useRef<InputRef>(null);
  const imageFileInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [query, setQuery] = useState("");
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [showInvoicesForm, setShowInvoicesForm] = useState(false);
  const [showSettingsDialog, setShowSettingsDialog] = useState(false);
  const [showExchangeDialog, setShowExchangeDialog] = useState(false);
  const [showPettyCashDialog, setShowPettyCashDialog] = useState(false);
  const [showOnlineOrdersDialog, setShowOnlineOrdersDialog] = useState(false);
  const [showNotificationsDrawer, setShowNotificationsDrawer] = useState(false);
  const [targetOrderId, setTargetOrderId] = useState<string | null>(null);
  const [processingOrdersCount, setProcessingOrdersCount] = useState<number>(0);
  const [openingDrawer, setOpeningDrawer] = useState(false);
  const desktopMode = isTauriApp();

  const fetchProcessingOrdersCount = useCallback(async () => {
    try {
      const res = await api.get("/api/v1/pos/orders/processing-count");
      if (typeof res.data?.count === "number") {
        setProcessingOrdersCount(res.data.count);
        return;
      }
    } catch {
      try {
        const { startDate, endDate } = getCurrentSLMonthBounds();
        const erpRes = await api.get("/api/v1/erp/orders", {
          params: { status: "Processing", from: "Website", startDate, endDate, page: 1, limit: 1 },
        });
        const total = erpRes.data?.total ?? (erpRes.data?.dataList?.length || 0);
        setProcessingOrdersCount(total);
      } catch (err) {
        console.debug("[POSHero] Failed to fetch processing orders count", err);
      }
    }
  }, []);

  const {
    notifications,
    unreadCount,
    markAsRead,
    markAllAsRead,
    deleteNotification,
    clearAllNotifications,
  } = usePOSNotifications(() => {
    fetchProcessingOrdersCount();
  });

  useEffect(() => {
    if (!currentUser) return;
    fetchProcessingOrdersCount();
    const interval = setInterval(fetchProcessingOrdersCount, 30000);

    return () => {
      clearInterval(interval);
    };
  }, [currentUser, fetchProcessingOrdersCount]);

  const handleOpenOrderFromNotification = (orderId: string) => {
    setTargetOrderId(orderId);
    setShowOnlineOrdersDialog(true);
  };

  // Verification gate state
  const [verifyOpen, setVerifyOpen] = useState(false);
  const [verifyPermission, setVerifyPermission] = useState<string>("");
  const [verifyTitle, setVerifyTitle] = useState("");
  const [verifyDescription, setVerifyDescription] = useState("");
  const [pendingAction, setPendingAction] = useState<(() => void) | null>(null);

  const requestVerify = (
    permission: string,
    title: string,
    description: string,
    onSuccess: () => void
  ) => {
    setVerifyPermission(permission);
    setVerifyTitle(title);
    setVerifyDescription(description);
    setPendingAction(() => onSuccess);
    setVerifyOpen(true);
  };

  const handleVerifySuccess = () => {
    setVerifyOpen(false);
    if (pendingAction) pendingAction();
    setPendingAction(null);
  };

  const handleVerifyCancel = () => {
    setVerifyOpen(false);
    setPendingAction(null);
  };

  const handleLocationClick = () => {
    // Skip verification on first setup (no stock selected yet)
    const hasInitialSetup = typeof window !== "undefined" && !!window.localStorage.getItem("neverbePOSStockId");
    if (!hasInitialSetup) {
      openStockDialog();
      return;
    }
    requestVerify(
      "change_pos_location",
      "Verify Location Change",
      "Changing stock location requires security clearance. Please enter your password.",
      () => openStockDialog()
    );
  };

  const handlePettyCashClick = () => {
    requestVerify(
      "create_pos_petty_cash",
      "Verify Petty Cash Access",
      "Accessing petty cash management requires security clearance. Please enter your password.",
      () => setShowPettyCashDialog(true)
    );
  };

  const handleOnlineOrdersClick = () => {
    const role = getPOSUserRole();
    const permissions = getPOSUserPermissions();
    const isAllowed = role === "admin" || role === "superadmin" || permissions.includes("process_online_orders");

    if (isAllowed) {
      setShowOnlineOrdersDialog(true);
    } else {
      requestVerify(
        "process_online_orders",
        "Verify Online Orders Access",
        "Processing online orders requires security clearance ('process_online_orders'). Please enter authorized credentials.",
        () => setShowOnlineOrdersDialog(true)
      );
    }
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStockId) return;

    if (query.trim()) {
      searchProducts(query);
    } else {
      loadProducts(selectedStockId);
    }
  };

  const handleImageFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setQuery("");
    void searchProductsByImage(file);
  };

  const handleSearchPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const clipboardItems = e.clipboardData?.items;
    if (!clipboardItems) return;
    for (let i = 0; i < clipboardItems.length; i += 1) {
      const item = clipboardItems[i];
      if (item.type.startsWith("image/")) {
        const blob = item.getAsFile();
        if (blob) {
          e.preventDefault();
          setQuery("");
          void searchProductsByImage(blob);
          return;
        }
      }
    }
  };

  const stopCameraStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  useEffect(() => {
    if (!cameraOpen) {
      stopCameraStream();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      return;
    }
    let cancelled = false;
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: "environment" }, audio: false })
      .then((stream) => {
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      })
      .catch(() => {
        if (!cancelled) {
          setCameraError("Unable to access camera. Check OS/browser permissions.");
        }
      });

    return () => {
      cancelled = true;
      stopCameraStream();
    };
  }, [cameraOpen, stopCameraStream]);

  const handleOpenCamera = () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError("Camera access is not available on this device.");
    } else {
      setCameraError(null);
    }
    setCameraOpen(true);
  };

  const handleCapturePhoto = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        setCameraOpen(false);
        setQuery("");
        void searchProductsByImage(blob);
      },
      "image/jpeg",
      0.88
    );
  };


  const handleLogout = async () => {
    try {
      await logout();
      toast.success("Logged out successfully");
    } catch (error) {
      console.error("Logout Error:", error);
      toast.error("Failed to log out");
    }
  };

  const handleFocusSearch = useCallback(() => {
    searchInputRef.current?.focus({ cursor: "all" });
  }, []);

  const handleShortcutPayment = useCallback(() => {
    if (items.length === 0) {
      toast.error("Add items to cart before checkout");
      return;
    }
    openPaymentDialog();
  }, [items.length, openPaymentDialog]);

  const handleShortcutCashDrawer = useCallback(() => {
    if (!isTauriApp() || openingDrawer) return;
    setOpeningDrawer(true);
    void openCashDrawerDirect()
      .then(() => toast.success("Cash drawer opened"))
      .catch((err: unknown) => {
        const msg = err instanceof Error ? err.message : String(err);
        toast.error(msg || "Failed to open cash drawer");
      })
      .finally(() => setOpeningDrawer(false));
  }, [openingDrawer]);

  usePOSKeyboardShortcuts({
    enabled: !!currentUser,
    onFocusSearch: handleFocusSearch,
    onOpenPayment: handleShortcutPayment,
    onOpenExchange: () => setShowExchangeDialog(true),
    onOpenInvoices: () => setShowInvoicesForm(true),
    onOpenCashDrawer: isTauriApp() ? handleShortcutCashDrawer : undefined,
  });

  return (
    <>
      <div className="flex flex-col gap-2.5 sm:gap-3">
        {/* Top Header Row with Brand & Status */}
        <div className="p-2.5 sm:p-4 flex flex-col md:flex-row md:items-center justify-between gap-2.5 sm:gap-3 bg-card rounded-2xl shadow-xs border border-card-border">
          {/* Brand Logo & Location */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center pr-2.5 border-r border-card-border">
              <BrandLogo variant="short" tone="dark" className="h-5 sm:h-6 w-auto shrink-0" />
            </div>

            {/* Location Selector */}
            <div
              className="flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3.5 h-9 sm:h-11 rounded-[10px] bg-brand text-white cursor-pointer transition-colors duration-200 hover:bg-brand-hover shadow-xs shrink-0 group"
              onClick={handleLocationClick}
              role="button"
              tabIndex={0}
              aria-label="Change Stock Location"
            >
              <IconMapPin size={15} className="text-emerald-200 group-hover:text-white shrink-0 transition-colors" />
              <span className="text-[11px] sm:text-xs font-bold uppercase text-white truncate max-w-[130px] sm:max-w-[200px] font-mono tracking-wider">
                {currentStock?.label || currentStock?.name || "Select Stock"}
              </span>
            </div>

            {/* Connection Status Indicator */}
            <div
              className={`flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3.5 h-9 sm:h-11 rounded-[10px] border text-[10px] sm:text-[11px] font-bold uppercase tracking-wider justify-center select-none shrink-0 font-mono ${
                isOnline
                  ? "bg-surface text-text-main border-card-border"
                  : "bg-amber-50 text-amber-800 border-amber-200 animate-pulse"
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${isOnline ? "bg-emerald-600 animate-pulse" : "bg-amber-500"}`} />
              <span>{isOnline ? "Online" : `Offline (${offlineQueue?.length || 0})`}</span>
            </div>
          </div>

          {/* Quick Actions Row */}
          <div
            className={`grid ${desktopMode ? "grid-cols-8" : "grid-cols-7"} gap-1.5 sm:flex sm:items-center sm:gap-2 w-full md:w-auto`}
          >
            <Tooltip title="Item Exchange">
              <button
                type="button"
                onClick={() => setShowExchangeDialog(true)}
                className="flex items-center justify-center w-full h-10 sm:w-11 sm:h-11 rounded-[10px] bg-surface hover:bg-brand text-text-sub hover:text-white border border-card-border hover:border-brand transition-colors duration-200 shrink-0 cursor-pointer"
                aria-label="Exchange"
              >
                <IconArrowsExchange size={19} />
              </button>
            </Tooltip>
            <Tooltip title="Invoices">
              <button
                type="button"
                onClick={() => setShowInvoicesForm(true)}
                className="flex items-center justify-center w-full h-10 sm:w-11 sm:h-11 rounded-[10px] bg-surface hover:bg-brand text-text-sub hover:text-white border border-card-border hover:border-brand transition-colors duration-200 shrink-0 cursor-pointer"
                aria-label="Invoices"
              >
                <IconReceipt size={19} />
              </button>
            </Tooltip>
            <Tooltip title={`Orders Processing${processingOrdersCount > 0 ? ` (${processingOrdersCount} pending)` : ""}`}>
              <button
                type="button"
                onClick={handleOnlineOrdersClick}
                className="flex items-center justify-center w-full h-10 sm:w-11 sm:h-11 rounded-[10px] bg-surface hover:bg-brand text-text-sub hover:text-white border border-card-border hover:border-brand transition-colors duration-200 shrink-0 cursor-pointer relative"
                aria-label="Orders Processing"
              >
                <IconTruck size={19} />
                {processingOrdersCount > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 bg-brand text-white text-[9px] font-black rounded-full flex items-center justify-center border-2 border-white font-mono shadow-xs z-10">
                    {processingOrdersCount > 9 ? "9+" : processingOrdersCount}
                  </span>
                )}
              </button>
            </Tooltip>
            <Tooltip title={`Order Alerts (${unreadCount} unread)`}>
              <button
                type="button"
                onClick={() => setShowNotificationsDrawer(true)}
                className="flex items-center justify-center w-full h-10 sm:w-11 sm:h-11 rounded-[10px] bg-surface hover:bg-brand text-text-sub hover:text-white border border-card-border hover:border-brand transition-colors duration-200 shrink-0 cursor-pointer relative"
                aria-label="Order Alerts"
              >
                <IconBell size={19} />
                {unreadCount > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 bg-red-600 text-white text-[9px] font-black rounded-full flex items-center justify-center border-2 border-white font-mono animate-pulse z-10 shadow-xs">
                    {unreadCount > 9 ? "9+" : unreadCount}
                  </span>
                )}
              </button>
            </Tooltip>
            <Tooltip title="Petty Cash">
              <button
                type="button"
                onClick={handlePettyCashClick}
                className="flex items-center justify-center w-full h-10 sm:w-11 sm:h-11 rounded-[10px] bg-surface hover:bg-brand text-text-sub hover:text-white border border-card-border hover:border-brand transition-colors duration-200 shrink-0 cursor-pointer"
                aria-label="Petty Cash"
              >
                <IconCash size={19} />
              </button>
            </Tooltip>
            {desktopMode && (
              <Tooltip title="Open Cash Drawer (F9)">
                <button
                  type="button"
                  onClick={handleShortcutCashDrawer}
                  disabled={openingDrawer}
                  className="flex items-center justify-center w-full h-10 sm:w-11 sm:h-11 rounded-[10px] bg-surface hover:bg-brand text-text-sub hover:text-white border border-card-border hover:border-brand transition-colors duration-200 shrink-0 cursor-pointer disabled:opacity-50"
                  aria-label="Open Cash Drawer"
                >
                  <IconCashRegister size={19} />
                </button>
              </Tooltip>
            )}
            <Tooltip title="Settings">
              <button
                type="button"
                onClick={() => setShowSettingsDialog(true)}
                className="flex items-center justify-center w-full h-10 sm:w-11 sm:h-11 rounded-[10px] bg-surface hover:bg-brand text-text-sub hover:text-white border border-card-border hover:border-brand transition-colors duration-200 shrink-0 cursor-pointer"
                aria-label="Settings"
              >
                <IconSettings size={19} />
              </button>
            </Tooltip>
            <Tooltip title="Logout">
              <button
                type="button"
                onClick={handleLogout}
                className="flex items-center justify-center w-full h-10 sm:w-11 sm:h-11 rounded-[10px] bg-red-50 hover:bg-red-600 text-red-600 hover:text-white border border-red-200 hover:border-red-600 transition-colors duration-200 shrink-0 cursor-pointer"
                aria-label="Logout"
              >
                <IconLogout size={19} />
              </button>
            </Tooltip>
          </div>
        </div>

        {/* Search Row */}
        <div className="p-2 sm:p-3 bg-card rounded-2xl shadow-xs border border-card-border">
          <input
            ref={imageFileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={handleImageFileChange}
            aria-label="Upload product image for visual search"
          />
          <form onSubmit={handleSearch} className="flex items-center gap-2 sm:gap-2.5 w-full">
            <Input
              ref={searchInputRef}
              size="large"
              allowClear
              placeholder="Search products by name, SKU, or paste image (Ctrl+V)... (F2)"
              value={query}
              onPaste={handleSearchPaste}
              onChange={(e) => {
                const val = e.target.value;
                setQuery(val);
                if (!val.trim() && selectedStockId && !imageSearchPreviewUrl) {
                  loadProducts(selectedStockId);
                }
              }}
              prefix={<IconSearch size={18} className="text-text-muted mr-1.5 shrink-0" />}
              className="pos-search-input flex-1 rounded-[10px] bg-surface border-card-border focus:bg-white focus:border-brand hover:bg-white h-10 sm:h-12 shadow-none"
            />
            <Tooltip title="Search by Photo (Upload or Ctrl+V)">
              <button
                type="button"
                onClick={() => imageFileInputRef.current?.click()}
                disabled={!selectedStockId || isProductsLoading}
                className="shrink-0 inline-flex items-center justify-center w-10 h-10 sm:w-12 sm:h-12 rounded-[10px] bg-surface hover:bg-brand text-text-sub hover:text-white border border-card-border hover:border-brand transition-colors duration-200 cursor-pointer disabled:opacity-50"
                aria-label="Upload photo for visual search"
              >
                <IconPhoto size={19} />
              </button>
            </Tooltip>
            <Tooltip title="Snap Photo with Camera">
              <button
                type="button"
                onClick={handleOpenCamera}
                disabled={!selectedStockId || isProductsLoading}
                className="shrink-0 inline-flex items-center justify-center w-10 h-10 sm:w-12 sm:h-12 rounded-[10px] bg-surface hover:bg-brand text-text-sub hover:text-white border border-card-border hover:border-brand transition-colors duration-200 cursor-pointer disabled:opacity-50"
                aria-label="Open camera for visual search"
              >
                <IconCamera size={19} />
              </button>
            </Tooltip>
            <button
              type="submit"
              className="shrink-0 inline-flex items-center justify-center px-3.5 sm:px-6 h-10 sm:h-12 bg-brand hover:bg-brand-hover text-white font-bold text-xs uppercase tracking-wider rounded-[10px] transition-colors duration-200 shadow-xs cursor-pointer active:scale-95 select-none border-none font-mono"
            >
              Search
            </button>
          </form>

          {imageSearchPreviewUrl && (
            <div className="mt-2.5 flex items-center justify-between gap-2 px-3 py-2 rounded-[10px] bg-surface border border-card-border">
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src={imageSearchPreviewUrl}
                  alt="Visual search query"
                  className="w-9 h-9 rounded-md object-cover border border-card-border shrink-0 bg-white"
                />
                <div className="min-w-0">
                  <p className="text-xs font-bold text-text-main leading-tight">
                    Visual Similarity Matches
                  </p>
                  <p className="text-[11px] text-text-muted font-mono truncate">
                    Ranked by color, silhouette & edge match in current stock
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={clearImageSearch}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-red-50 text-text-sub hover:text-red-600 border border-card-border hover:border-red-200 text-xs font-semibold cursor-pointer transition-colors shrink-0"
              >
                <IconX size={14} />
                <span>Clear</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Camera Snap Modal for Visual Search */}
      <Modal
        open={cameraOpen}
        onCancel={() => setCameraOpen(false)}
        footer={null}
        title="Visual Product Search — Camera"
        centered
        destroyOnHidden
      >
        <div className="flex flex-col gap-3 pt-2">
          {cameraError ? (
            <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
              {cameraError}
            </div>
          ) : (
            <div className="relative w-full aspect-4/3 rounded-xl overflow-hidden bg-black">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover"
              />
            </div>
          )}
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setCameraOpen(false)}
              className="px-4 h-10 rounded-[10px] bg-surface border border-card-border text-text-main text-xs font-bold cursor-pointer"
            >
              Cancel
            </button>
            {!cameraError && (
              <button
                type="button"
                onClick={handleCapturePhoto}
                className="inline-flex items-center gap-1.5 px-4 h-10 rounded-[10px] bg-brand hover:bg-brand-hover text-white text-xs font-bold uppercase tracking-wider font-mono cursor-pointer border-none"
              >
                <IconCamera size={16} />
                <span>Snap & Match</span>
              </button>
            )}
          </div>
        </div>
      </Modal>

      {/* Action Dialogs */}
      <POSOnlineOrdersDialog
        open={showOnlineOrdersDialog}
        onClose={() => {
          setShowOnlineOrdersDialog(false);
          setTargetOrderId(null);
          fetchProcessingOrdersCount();
        }}
        selectedStockId={selectedStockId}
        initialOrderId={targetOrderId}
        onOrderProcessed={() => {
          setProcessingOrdersCount((prev) => Math.max(0, prev - 1));
          fetchProcessingOrdersCount();
        }}
      />
      <POSNotificationDrawer
        open={showNotificationsDrawer}
        onClose={() => setShowNotificationsDrawer(false)}
        notifications={notifications}
        unreadCount={unreadCount}
        onMarkAsRead={markAsRead}
        onMarkAllAsRead={markAllAsRead}
        onDelete={deleteNotification}
        onClearAll={clearAllNotifications}
        onOpenOrder={handleOpenOrderFromNotification}
      />
      <POSInvoiceDialog open={showInvoicesForm} onClose={() => setShowInvoicesForm(false)} />
      <POSSettingsDialog open={showSettingsDialog} onClose={() => setShowSettingsDialog(false)} />
      <POSExchangeDialog open={showExchangeDialog} onClose={() => setShowExchangeDialog(false)} />
      <POSPettyCashDialog open={showPettyCashDialog} onClose={() => setShowPettyCashDialog(false)} />
      <POSCredentialVerifyAndRequestAuthorizeForm
        open={verifyOpen}
        onCancel={handleVerifyCancel}
        onSuccess={handleVerifySuccess}
        title={verifyTitle}
        description={verifyDescription}
        requiredPermission={verifyPermission}
      />
    </>
  );
}
