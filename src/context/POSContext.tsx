import React, {
  createContext,
  useContext,
  useReducer,
  useEffect,
  ReactNode,
  useCallback,
  useMemo,
  useRef,
} from "react";
import { POSCartItem, POSProduct, POSStock, POSOrder } from "@/model/POSTypes";
import { usePOSAuth } from "@/context/POSAuthContext";
import api from "@/lib/api";
import toast from "react-hot-toast";
import { normalizeImageForSearch } from "../utils/imageSearch";
import {
  evaluatePOSPromotions,
  type POSPromoEvaluationResult,
  type POSPromotion,
} from "../utils/promoEngine";

// ================================
// State Interface
// ================================
interface POSState {
  items: POSCartItem[];
  invoiceId: string | null;
  showPaymentDialog: boolean;
  isInvoiceLoading: boolean;
  products: POSProduct[];
  isProductsLoading: boolean;
  selectedStockId: string | null;
  stocks: POSStock[];
  isStocksLoading: boolean;
  showStockDialog: boolean;
  previewInvoice: boolean;
  previewOrder: POSOrder | null;
  isOnline: boolean;
  offlineQueue: any[];
  todayOrdersCount: number;
  imageSearchPreviewUrl: string | null;
  promotions: POSPromotion[];
  applyPromotions: boolean;
}

// ================================
// Actions
// ================================
type POSAction =
  | { type: "SET_ITEMS"; payload: POSCartItem[] }
  | { type: "CLEAR_ITEMS" }
  | { type: "SET_INVOICE_LOADING"; payload: boolean }
  | { type: "SET_SHOW_PAYMENT_DIALOG"; payload: boolean }
  | { type: "SET_PREVIEW_INVOICE"; payload: boolean }
  | { type: "SET_PREVIEW_ORDER"; payload: POSOrder | null }
  | { type: "SET_INVOICE_ID"; payload: string }
  | { type: "SET_SELECTED_STOCK_ID"; payload: string | null }
  | { type: "SET_SHOW_STOCK_DIALOG"; payload: boolean }
  | { type: "SET_STOCKS"; payload: POSStock[] }
  | { type: "SET_STOCKS_LOADING"; payload: boolean }
  | { type: "SET_PRODUCTS"; payload: POSProduct[] }
  | { type: "SET_PRODUCTS_LOADING"; payload: boolean }
  | { type: "SET_ONLINE"; payload: boolean }
  | { type: "SET_OFFLINE_QUEUE"; payload: any[] }
  | { type: "SET_TODAY_ORDERS_COUNT"; payload: number }
  | { type: "SET_IMAGE_SEARCH_PREVIEW"; payload: string | null }
  | { type: "SET_PROMOTIONS"; payload: POSPromotion[] }
  | { type: "SET_APPLY_PROMOTIONS"; payload: boolean };

// ================================
// Context Interface
// ================================
interface POSContextType extends POSState {
  promoEvaluation: POSPromoEvaluationResult;
  loadPromotions: () => Promise<void>;
  setApplyPromotions: (enabled: boolean) => void;
  loadCart: (stockIdOverride?: string) => Promise<void>;
  addItemToCart: (item: POSCartItem) => Promise<void>;
  removeItemFromCart: (item: POSCartItem) => Promise<void>;
  loadStocks: () => Promise<void>;
  selectStock: (stockId: string) => void;
  loadProducts: (stockId: string) => Promise<void>;
  searchProducts: (query: string) => Promise<void>;
  searchProductsByImage: (fileOrBlob: Blob) => Promise<void>;
  clearImageSearch: () => void;
  regenerateInvoiceId: () => void;
  openPaymentDialog: () => void;
  closePaymentDialog: () => void;
  openStockDialog: () => void;
  closeStockDialog: () => void;
  setPreview: (order: POSOrder | null) => void;
  closePreview: () => void;
  placePOSOrder: (order: any) => Promise<any>;
  fetchTodayOrdersCount: (stockId: string) => Promise<void>;
}

// ================================
// Initial State
// ================================
const initialState: POSState = {
  items: [],
  invoiceId: null,
  showPaymentDialog: false,
  isInvoiceLoading: false,
  products: [],
  isProductsLoading: false,
  selectedStockId: null,
  stocks: [],
  isStocksLoading: false,
  showStockDialog: false,
  previewInvoice: false,
  previewOrder: null,
  isOnline: true,
  offlineQueue: [],
  todayOrdersCount: 0,
  imageSearchPreviewUrl: null,
  promotions: [],
  applyPromotions: true,
};

// ================================
// Reducer
// ================================
const posReducer = (state: POSState, action: POSAction): POSState => {
  switch (action.type) {
    case "SET_ITEMS":
      return { ...state, items: action.payload };
    case "CLEAR_ITEMS":
      return { ...state, items: [] };
    case "SET_INVOICE_LOADING":
      return { ...state, isInvoiceLoading: action.payload };
    case "SET_SHOW_PAYMENT_DIALOG":
      return { ...state, showPaymentDialog: action.payload };
    case "SET_PREVIEW_INVOICE":
      return { ...state, previewInvoice: action.payload };
    case "SET_PREVIEW_ORDER":
      return { ...state, previewOrder: action.payload };
    case "SET_INVOICE_ID":
      return { ...state, invoiceId: action.payload };
    case "SET_SELECTED_STOCK_ID":
      return { ...state, selectedStockId: action.payload };
    case "SET_SHOW_STOCK_DIALOG":
      return { ...state, showStockDialog: action.payload };
    case "SET_STOCKS":
      return { ...state, stocks: action.payload };
    case "SET_STOCKS_LOADING":
      return { ...state, isStocksLoading: action.payload };
    case "SET_PRODUCTS":
      return { ...state, products: action.payload };
    case "SET_PRODUCTS_LOADING":
      return { ...state, isProductsLoading: action.payload };
    case "SET_ONLINE":
      return { ...state, isOnline: action.payload };
    case "SET_OFFLINE_QUEUE":
      return { ...state, offlineQueue: action.payload };
    case "SET_TODAY_ORDERS_COUNT":
      return { ...state, todayOrdersCount: action.payload };
    case "SET_IMAGE_SEARCH_PREVIEW":
      return { ...state, imageSearchPreviewUrl: action.payload };
    case "SET_PROMOTIONS":
      return { ...state, promotions: action.payload };
    case "SET_APPLY_PROMOTIONS":
      return { ...state, applyPromotions: action.payload };
    default:
      return state;
  }
};

// ================================
// Utils
// ================================
const generateInvoiceId = () => {
  const now = new Date();
  const datePart = now.toISOString().slice(2, 10).replace(/-/g, "");
  const randPart = Math.floor(100000 + Math.random() * 900000);
  return `${datePart}${randPart}`;
};

// ================================
// Context Creation
// ================================
const POSContext = createContext<POSContextType | undefined>(undefined);

export const POSProvider = ({ children }: { children: ReactNode }) => {
  const { currentUser } = usePOSAuth();
  const [state, dispatch] = useReducer(posReducer, initialState);
  const imagePreviewRef = useRef<string | null>(null);

  const setImageSearchPreview = useCallback((nextUrl: string | null) => {
    if (imagePreviewRef.current && imagePreviewRef.current !== nextUrl) {
      URL.revokeObjectURL(imagePreviewRef.current);
    }
    imagePreviewRef.current = nextUrl;
    dispatch({ type: "SET_IMAGE_SEARCH_PREVIEW", payload: nextUrl });
  }, []);

  useEffect(() => {
    return () => {
      if (imagePreviewRef.current) {
        URL.revokeObjectURL(imagePreviewRef.current);
      }
    };
  }, []);

  // ================================
  // Async Actions (with Local Caching & Offline support)
  // ================================

  const loadPromotions = useCallback(async () => {
    const cacheKey = "neverbePOSCachedPromotions";
    try {
      if (navigator.onLine && currentUser) {
        const { data } = await api.get("/api/v1/pos/promotions");
        const list: POSPromotion[] = Array.isArray(data) ? data : [];
        dispatch({ type: "SET_PROMOTIONS", payload: list });
        localStorage.setItem(cacheKey, JSON.stringify(list));
      } else {
        const cached = localStorage.getItem(cacheKey);
        if (cached) {
          dispatch({ type: "SET_PROMOTIONS", payload: JSON.parse(cached) });
        }
      }
    } catch (error) {
      console.warn("Failed to load POS promotions:", error);
      const cached = localStorage.getItem(cacheKey);
      if (cached) {
        dispatch({ type: "SET_PROMOTIONS", payload: JSON.parse(cached) });
      }
    }
  }, [currentUser]);

  const loadProducts = useCallback(async (stockId: string) => {
    setImageSearchPreview(null);
    dispatch({ type: "SET_PRODUCTS_LOADING", payload: true });
    void loadPromotions();
    try {
      if (navigator.onLine && currentUser) {
        const { data } = await api.get("/api/v1/pos/products", {
          params: { stockId, size: 10000 },
        });
        dispatch({ type: "SET_PRODUCTS", payload: data });
        localStorage.setItem(`neverbePOSCachedProducts_${stockId}`, JSON.stringify(data));
      } else {
        const cached = localStorage.getItem(`neverbePOSCachedProducts_${stockId}`);
        if (cached) {
          dispatch({ type: "SET_PRODUCTS", payload: JSON.parse(cached) });
        } else {
          toast.error("No cached products found for this location");
        }
      }
    } catch (error) {
      console.error("Load Products Error:", error);
      const cached = localStorage.getItem(`neverbePOSCachedProducts_${stockId}`);
      if (cached) {
        dispatch({ type: "SET_PRODUCTS", payload: JSON.parse(cached) });
      } else {
        toast.error("Failed to load products");
      }
    } finally {
      dispatch({ type: "SET_PRODUCTS_LOADING", payload: false });
    }
  }, [currentUser, setImageSearchPreview, loadPromotions]);

  const searchProducts = useCallback(
    async (query: string) => {
      if (!state.selectedStockId) return;
      setImageSearchPreview(null);
      dispatch({ type: "SET_PRODUCTS_LOADING", payload: true });
      try {
        if (navigator.onLine && currentUser) {
          const { data } = await api.get("/api/v1/pos/products", {
            params: { stockId: state.selectedStockId, query },
          });
          dispatch({ type: "SET_PRODUCTS", payload: data });
        } else {
          const cached = localStorage.getItem(`neverbePOSCachedProducts_${state.selectedStockId}`);
          if (cached) {
            const allProducts: POSProduct[] = JSON.parse(cached);
            const q = query.toLowerCase();
            const filtered = allProducts.filter(p => {
              const nameMatch = p.name?.toLowerCase().includes(q);
              const skuMatch = p.sku?.toLowerCase().includes(q);
              const brandMatch = p.brand?.toLowerCase().includes(q);
              const categoryMatch = p.category?.toLowerCase().includes(q);
              const variantMatch = p.variants?.some(v =>
                v.name?.toLowerCase().includes(q) ||
                v.variantName?.toLowerCase().includes(q) ||
                v.color?.toLowerCase().includes(q) ||
                v.id?.toLowerCase().includes(q) ||
                v.variantId?.toLowerCase().includes(q)
              );
              return nameMatch || skuMatch || brandMatch || categoryMatch || variantMatch;
            });
            dispatch({ type: "SET_PRODUCTS", payload: filtered });
          }
        }
      } catch (error) {
        console.error("Search Products Error:", error);
        const cached = localStorage.getItem(`neverbePOSCachedProducts_${state.selectedStockId}`);
        if (cached) {
          const allProducts: POSProduct[] = JSON.parse(cached);
          const q = query.toLowerCase();
          const filtered = allProducts.filter(p => {
            const nameMatch = p.name?.toLowerCase().includes(q);
            const skuMatch = p.sku?.toLowerCase().includes(q);
            const brandMatch = p.brand?.toLowerCase().includes(q);
            const categoryMatch = p.category?.toLowerCase().includes(q);
            const variantMatch = p.variants?.some(v =>
              v.name?.toLowerCase().includes(q) ||
              v.variantName?.toLowerCase().includes(q) ||
              v.color?.toLowerCase().includes(q) ||
              v.id?.toLowerCase().includes(q) ||
              v.variantId?.toLowerCase().includes(q)
            );
            return nameMatch || skuMatch || brandMatch || categoryMatch || variantMatch;
          });
          dispatch({ type: "SET_PRODUCTS", payload: filtered });
        } else {
          toast.error("Failed to search products");
        }
      } finally {
        dispatch({ type: "SET_PRODUCTS_LOADING", payload: false });
      }
    },
    [state.selectedStockId, setImageSearchPreview],
  );

  const loadCart = useCallback(
    async (stockIdOverride?: string) => {
      const targetStockId = stockIdOverride || state.selectedStockId;
      if (!targetStockId) return;

      const localCart = localStorage.getItem(`neverbePOSCart_${targetStockId}`);
      const items = localCart ? JSON.parse(localCart) : [];
      dispatch({ type: "SET_ITEMS", payload: items });

      if (navigator.onLine && currentUser) {
        try {
          const { data } = await api.get("/api/v1/pos/cart", {
            params: { stockId: targetStockId },
          });
          if (items.length === 0 && data.length > 0) {
            dispatch({ type: "SET_ITEMS", payload: data });
            localStorage.setItem(`neverbePOSCart_${targetStockId}`, JSON.stringify(data));
          }
        } catch (e) {
          console.warn("Background cart load failed, using local cart.", e);
        }
      }
    },
    [state.selectedStockId, currentUser],
  );

  const addItemToCart = useCallback(
    async (item: POSCartItem) => {
      const targetStockId = state.selectedStockId;
      if (!targetStockId) return;

      const localCart = localStorage.getItem(`neverbePOSCart_${targetStockId}`);
      const items: POSCartItem[] = localCart ? JSON.parse(localCart) : [];
      const existingIdx = items.findIndex(i => i.variantId === item.variantId && i.size === item.size);

      if (existingIdx > -1) {
        items[existingIdx].quantity += item.quantity;
        items[existingIdx].discount =
          (items[existingIdx].discount || 0) + (item.discount || 0);
        if (!items[existingIdx].brand && item.brand) {
          items[existingIdx].brand = item.brand;
        }
        if (!items[existingIdx].category && item.category) {
          items[existingIdx].category = item.category;
        }
        if (item.isMinusStock) {
          items[existingIdx].isMinusStock = true;
        }
      } else {
        items.push(item);
      }

      localStorage.setItem(`neverbePOSCart_${targetStockId}`, JSON.stringify(items));
      dispatch({ type: "SET_ITEMS", payload: items });

      if (navigator.onLine && currentUser) {
        try {
          const formData = new FormData();
          formData.append("data", JSON.stringify(item));
          await api.post("/api/v1/pos/cart", formData);
        } catch (error) {
          console.warn("Background cart sync failed", error);
        }
      }
    },
    [state.selectedStockId, currentUser],
  );

  const removeItemFromCart = useCallback(
    async (item: POSCartItem) => {
      const targetStockId = state.selectedStockId;
      if (!targetStockId) return;

      const localCart = localStorage.getItem(`neverbePOSCart_${targetStockId}`);
      let items: POSCartItem[] = localCart ? JSON.parse(localCart) : [];
      const existingIdx = items.findIndex(i => i.variantId === item.variantId && i.size === item.size);

      if (existingIdx > -1) {
        const prevQty = items[existingIdx].quantity;
        const removeQty = Math.min(prevQty, item.quantity);
        const nextQty = prevQty - removeQty;
        if (nextQty <= 0) {
          items = items.filter(i => !(i.variantId === item.variantId && i.size === item.size));
        } else {
          items[existingIdx].quantity = nextQty;
          if (prevQty > 0 && items[existingIdx].discount) {
            items[existingIdx].discount =
              Math.round(((items[existingIdx].discount * nextQty) / prevQty) * 100) / 100;
          }
        }
      }

      localStorage.setItem(`neverbePOSCart_${targetStockId}`, JSON.stringify(items));
      dispatch({ type: "SET_ITEMS", payload: items });

      if (navigator.onLine && currentUser) {
        try {
          const formData = new FormData();
          formData.append("data", JSON.stringify(item));
          await api.delete("/api/v1/pos/cart", { data: formData });
        } catch (error) {
          console.warn("Background cart delete sync failed", error);
        }
      }
    },
    [state.selectedStockId, currentUser],
  );

  const fetchTodayOrdersCount = useCallback(async (stockId: string) => {
    if (!stockId) return;
    try {
      if (navigator.onLine && currentUser) {
        const { data } = await api.get("/api/v1/pos/orders/today-count", {
          params: { stockId },
        });
        const count = typeof data.count === "number" ? data.count : 0;
        dispatch({ type: "SET_TODAY_ORDERS_COUNT", payload: count });
        localStorage.setItem(`neverbePOSTodayOrdersCount_${stockId}`, String(count));
      } else {
        const cached = localStorage.getItem(`neverbePOSTodayOrdersCount_${stockId}`);
        dispatch({ type: "SET_TODAY_ORDERS_COUNT", payload: cached ? Number(cached) : 0 });
      }
    } catch (error) {
      console.error("Fetch Today Orders Count Error:", error);
      const cached = localStorage.getItem(`neverbePOSTodayOrdersCount_${stockId}`);
      dispatch({ type: "SET_TODAY_ORDERS_COUNT", payload: cached ? Number(cached) : 0 });
    }
  }, [currentUser]);

  const selectStock = useCallback((stockId: string) => {
    dispatch({ type: "SET_SELECTED_STOCK_ID", payload: stockId });
    localStorage.setItem("neverbePOSStockId", stockId);
    dispatch({ type: "SET_SHOW_STOCK_DIALOG", payload: false });
    dispatch({ type: "SET_PRODUCTS", payload: [] });
    loadProducts(stockId);
    loadCart(stockId);
    fetchTodayOrdersCount(stockId);
  }, [loadProducts, loadCart, fetchTodayOrdersCount]);

  const loadStocks = useCallback(async () => {
    dispatch({ type: "SET_STOCKS_LOADING", payload: true });
    let loadedStocks: POSStock[] | null = null;
    try {
      if (navigator.onLine && currentUser) {
        const { data } = await api.get("/api/v1/pos/stocks");
        loadedStocks = Array.isArray(data) ? data : [];
        dispatch({ type: "SET_STOCKS", payload: loadedStocks });
        localStorage.setItem("neverbePOSCachedStocks", JSON.stringify(loadedStocks));
      } else {
        const cached = localStorage.getItem("neverbePOSCachedStocks");
        if (cached) {
          loadedStocks = JSON.parse(cached);
          dispatch({ type: "SET_STOCKS", payload: loadedStocks || [] });
        }
      }
    } catch (error: any) {
      console.error("Load Stocks Error:", error);
      const status = error?.status || error?.response?.status;
      if (
        status === 401 ||
        status === 403 ||
        error?.message?.includes("401") ||
        error?.message?.includes("403") ||
        error?.message?.toLowerCase().includes("unauthorized") ||
        error?.message?.toLowerCase().includes("forbidden")
      ) {
        localStorage.removeItem("neverbePOSCachedStocks");
        dispatch({ type: "SET_STOCKS", payload: [] });
        toast.error("Unauthorized: Your account lacks permission to access POS stocks.");
      } else {
        const cached = localStorage.getItem("neverbePOSCachedStocks");
        if (cached) {
          loadedStocks = JSON.parse(cached);
          dispatch({ type: "SET_STOCKS", payload: loadedStocks || [] });
        } else {
          toast.error("Failed to load stocks");
        }
      }
    } finally {
      dispatch({ type: "SET_STOCKS_LOADING", payload: false });
    }

    if (loadedStocks && loadedStocks.length > 0) {
      const savedStockId = localStorage.getItem("neverbePOSStockId");
      const hasValidSaved = Boolean(
        savedStockId && loadedStocks.some((s) => s.id === savedStockId),
      );
      if (!hasValidSaved) {
        if (savedStockId) {
          localStorage.removeItem("neverbePOSStockId");
        }
        if (loadedStocks.length === 1) {
          selectStock(loadedStocks[0].id);
        } else {
          dispatch({ type: "SET_SELECTED_STOCK_ID", payload: null });
          dispatch({ type: "SET_SHOW_STOCK_DIALOG", payload: true });
        }
      }
    } else if (!localStorage.getItem("neverbePOSStockId")) {
      dispatch({ type: "SET_SHOW_STOCK_DIALOG", payload: true });
    }
  }, [currentUser, selectStock]);

  const regenerateInvoiceId = useCallback(() => {
    const newId = generateInvoiceId();
    dispatch({ type: "SET_INVOICE_ID", payload: newId });
    localStorage.setItem("posInvoiceId", newId);
  }, []);

  // ================================
  // Offline Sync Queue & Order Placing
  // ================================

  const syncOfflineQueue = useCallback(async () => {
    if (!navigator.onLine || !currentUser) return;
    const queueStr = localStorage.getItem("neverbePOSOfflineQueue");
    if (!queueStr) return;
    const queue: any[] = JSON.parse(queueStr);
    if (queue.length === 0) return;

    const toastId = toast.loading(`Syncing ${queue.length} offline orders...`);
    const remainingQueue: any[] = [];
    let successCount = 0;

    for (const order of queue) {
      try {
        const formData = new FormData();
        formData.append("data", JSON.stringify(order));
        await api.post("/api/v1/pos/orders", formData);
        successCount++;
      } catch (error) {
        console.error("Failed to sync offline order", order.orderId, error);
        remainingQueue.push(order);
      }
    }

    localStorage.setItem("neverbePOSOfflineQueue", JSON.stringify(remainingQueue));
    dispatch({ type: "SET_OFFLINE_QUEUE", payload: remainingQueue });

    if (successCount > 0) {
      toast.success(`Successfully synced ${successCount} offline orders!`, { id: toastId });
      if (state.selectedStockId) {
        fetchTodayOrdersCount(state.selectedStockId);
      }
    } else {
      toast.dismiss(toastId);
    }
  }, [state.selectedStockId, fetchTodayOrdersCount]);

  const placePOSOrder = useCallback(
    async (order: any) => {
      if (navigator.onLine && currentUser) {
        const formData = new FormData();
        formData.append("data", JSON.stringify(order));
        const { data } = await api.post("/api/v1/pos/orders", formData);
        
        const targetStockId = state.selectedStockId;
        if (targetStockId) {
          localStorage.removeItem(`neverbePOSCart_${targetStockId}`);
        }
        dispatch({ type: "CLEAR_ITEMS" });

        if (state.selectedStockId) {
          fetchTodayOrdersCount(state.selectedStockId);
        }
        return data;
      } else {
        // Save to offline sync queue
        const queueStr = localStorage.getItem("neverbePOSOfflineQueue");
        const queue = queueStr ? JSON.parse(queueStr) : [];
        queue.push(order);
        localStorage.setItem("neverbePOSOfflineQueue", JSON.stringify(queue));
        dispatch({ type: "SET_OFFLINE_QUEUE", payload: queue });

        // Increment offline count immediately
        const nextCount = state.todayOrdersCount + 1;
        dispatch({ type: "SET_TODAY_ORDERS_COUNT", payload: nextCount });
        if (state.selectedStockId) {
          localStorage.setItem(`neverbePOSTodayOrdersCount_${state.selectedStockId}`, String(nextCount));
        }

        // Decrement local inventory size/variant caches immediately
        const targetStockId = state.selectedStockId;
        if (targetStockId) {
          // 1. Decrement products cached array totalStock
          const cachedProductsStr = localStorage.getItem(`neverbePOSCachedProducts_${targetStockId}`);
          if (cachedProductsStr) {
            const products: POSProduct[] = JSON.parse(cachedProductsStr);
            for (const item of order.items) {
              const prod = products.find(p => p.id === item.itemId);
              if (prod && prod.totalStock !== undefined) {
                prod.totalStock -= item.quantity;
              }
            }
            localStorage.setItem(`neverbePOSCachedProducts_${targetStockId}`, JSON.stringify(products));
            dispatch({ type: "SET_PRODUCTS", payload: products });
          }

          // 2. Decrement size-specific inventory cache
          for (const item of order.items) {
            const invCacheKey = `neverbePOSInventoryCache_${targetStockId}_${item.itemId}`;
            const cachedInvStr = localStorage.getItem(invCacheKey);
            if (cachedInvStr) {
              const inventoryList = JSON.parse(cachedInvStr);
              const invItem = inventoryList.find((inv: any) => inv.variantId === item.variantId && inv.size === item.size);
              if (invItem) {
                invItem.quantity -= item.quantity;
              }
              localStorage.setItem(invCacheKey, JSON.stringify(inventoryList));
            }
          }

          // Clear local cart
          localStorage.removeItem(`neverbePOSCart_${targetStockId}`);
        }
        dispatch({ type: "CLEAR_ITEMS" });

        // Return simulated backend response
        return {
          order: {
            ...order,
            id: order.orderId,
            createdAt: new Date().toISOString(),
          },
          isOffline: true,
        };
      }
    },
    [state.selectedStockId]
  );

  // ================================
  // Lifecycle Effects & Observers
  // ================================

  useEffect(() => {
    const handleOnline = () => {
      dispatch({ type: "SET_ONLINE", payload: true });
      toast.success("You are back online!");
      syncOfflineQueue();
    };
    const handleOffline = () => {
      dispatch({ type: "SET_ONLINE", payload: false });
      toast.error("You are offline. POS is running in offline mode.");
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    dispatch({ type: "SET_ONLINE", payload: navigator.onLine });

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [syncOfflineQueue]);

  useEffect(() => {
    if (currentUser) {
      let invId = localStorage.getItem("posInvoiceId");
      if (!invId) {
        invId = generateInvoiceId();
        localStorage.setItem("posInvoiceId", invId);
      }
      dispatch({ type: "SET_INVOICE_ID", payload: invId });

      const queueStr = localStorage.getItem("neverbePOSOfflineQueue");
      const queue = queueStr ? JSON.parse(queueStr) : [];
      dispatch({ type: "SET_OFFLINE_QUEUE", payload: queue });

      const stockId = localStorage.getItem("neverbePOSStockId");
      if (stockId) {
        dispatch({ type: "SET_SELECTED_STOCK_ID", payload: stockId });
        loadProducts(stockId);
        loadCart(stockId);
        fetchTodayOrdersCount(stockId);
      }

      loadStocks();
      void loadPromotions();

      if (navigator.onLine) {
        syncOfflineQueue();
      }
    } else {
      dispatch({ type: "CLEAR_ITEMS" });
      dispatch({ type: "SET_PRODUCTS", payload: [] });
      dispatch({ type: "SET_PROMOTIONS", payload: [] });
    }
  }, [currentUser, loadStocks, loadProducts, loadCart, loadPromotions, syncOfflineQueue, fetchTodayOrdersCount]);

  // UI Actions
  const openPaymentDialog = useCallback(
    () => dispatch({ type: "SET_SHOW_PAYMENT_DIALOG", payload: true }),
    [],
  );
  const closePaymentDialog = useCallback(
    () => dispatch({ type: "SET_SHOW_PAYMENT_DIALOG", payload: false }),
    [],
  );
  const openStockDialog = useCallback(
    () => dispatch({ type: "SET_SHOW_STOCK_DIALOG", payload: true }),
    [],
  );
  const closeStockDialog = useCallback(
    () => dispatch({ type: "SET_SHOW_STOCK_DIALOG", payload: false }),
    [],
  );
  const setPreview = useCallback((order: POSOrder | null) => {
    dispatch({ type: "SET_PREVIEW_ORDER", payload: order });
    dispatch({ type: "SET_PREVIEW_INVOICE", payload: !!order });
  }, []);
  const closePreview = useCallback(() => {
    dispatch({ type: "SET_PREVIEW_INVOICE", payload: false });
    dispatch({ type: "SET_PREVIEW_ORDER", payload: null });
  }, []);

  const searchProductsByImage = useCallback(
    async (fileOrBlob: Blob) => {
      if (!state.selectedStockId) {
        toast.error("Select a stock location first");
        return;
      }
      if (!navigator.onLine) {
        toast.error("Visual search requires an internet connection");
        return;
      }
      const previewUrl = URL.createObjectURL(fileOrBlob);
      setImageSearchPreview(previewUrl);
      dispatch({ type: "SET_PRODUCTS_LOADING", payload: true });
      try {
        const normalized = await normalizeImageForSearch(fileOrBlob);
        const form = new FormData();
        form.append("stockId", state.selectedStockId);
        form.append("limit", "24");
        form.append("image", normalized, "query.jpg");
        const { data } = await api.post("/api/v1/pos/products/image-search", form);
        const hits: POSProduct[] = Array.isArray(data) ? data : [];
        dispatch({ type: "SET_PRODUCTS", payload: hits });
        if (hits.length === 0) {
          toast("No matching items found in this stock", { icon: "🔍" });
        }
      } catch (error: any) {
        console.error("Image Search Error:", error);
        const msg = error?.response?.data?.message || error?.message || "Visual search failed";
        toast.error(msg);
      } finally {
        dispatch({ type: "SET_PRODUCTS_LOADING", payload: false });
      }
    },
    [state.selectedStockId, setImageSearchPreview],
  );

  const clearImageSearch = useCallback(() => {
    setImageSearchPreview(null);
    if (state.selectedStockId) {
      void loadProducts(state.selectedStockId);
    }
  }, [setImageSearchPreview, state.selectedStockId, loadProducts]);

  const setApplyPromotions = useCallback((enabled: boolean) => {
    dispatch({ type: "SET_APPLY_PROMOTIONS", payload: enabled });
  }, []);

  const enrichedCartItems = useMemo(() => {
    if (state.items.length === 0) return state.items;
    const productMap = new Map<string, POSProduct>();
    for (const p of state.products) {
      productMap.set(p.id, p);
    }
    return state.items.map((it) => {
      if (it.brand && it.category) return it;
      const prod = productMap.get(it.itemId);
      if (!prod) return it;
      return {
        ...it,
        brand: it.brand || prod.brand || "",
        category: it.category || prod.category || "",
      };
    });
  }, [state.items, state.products]);

  const promoEvaluation = useMemo<POSPromoEvaluationResult>(() => {
    const raw = evaluatePOSPromotions(state.promotions, enrichedCartItems);
    if (state.applyPromotions) {
      return raw;
    }
    return {
      ...raw,
      winners: [],
      totalPromotionDiscount: 0,
      appliedPromotionIds: [],
    };
  }, [state.promotions, enrichedCartItems, state.applyPromotions]);

  return (
    <POSContext.Provider
      value={{
        ...state,
        items: enrichedCartItems,
        promoEvaluation,
        loadPromotions,
        setApplyPromotions,
        loadCart,
        addItemToCart,
        removeItemFromCart,
        loadStocks,
        selectStock,
        loadProducts,
        searchProducts,
        searchProductsByImage,
        clearImageSearch,
        regenerateInvoiceId,
        openPaymentDialog,
        closePaymentDialog,
        openStockDialog,
        closeStockDialog,
        setPreview,
        closePreview,
        placePOSOrder,
        fetchTodayOrdersCount,
      }}
    >
      {children}
    </POSContext.Provider>
  );
};

export const usePOS = () => {
  const context = useContext(POSContext);
  if (!context) {
    throw new Error("usePOS must be used within a POSProvider");
  }
  return context;
};
