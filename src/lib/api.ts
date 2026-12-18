import axios from "axios";
import { clearPOSAuth, getPOSToken } from "@/lib/authToken";

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ||
  (import.meta.env.PROD
    ? "https://api.neverbe.lk"
    : "http://localhost:8080");

const api = axios.create({
  baseURL: API_BASE_URL,
});

// Request interceptor — auto-inject Go JWT bearer token & set Content-Type
api.interceptors.request.use(
  async (config) => {
    const token = getPOSToken();
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }

    if ((config.method || "get").toLowerCase() === "get" && !config.timeout) {
      config.timeout = 15000;
    }

    // Let the browser set the correct Content-Type for FormData (multipart/form-data with boundary)
    const isFormData =
      config.data instanceof FormData ||
      (config.data && typeof config.data.append === "function");
    if (!isFormData) {
      config.headers["Content-Type"] = "application/json";
    } else {
      delete config.headers["Content-Type"];
    }

    return config;
  },
  (error) => Promise.reject(error),
);

// Response interceptor — unwrap data, retry transient GET drops, handle errors
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const reqConfig = error.config as (typeof error.config & { __networkRetried?: boolean }) | undefined;
    const isGet = (reqConfig?.method || "get").toLowerCase() === "get";
    const isCancelled = error?.code === "ERR_CANCELED" || reqConfig?.signal?.aborted;
    if (!error.response && reqConfig && isGet && !reqConfig.__networkRetried && !isCancelled) {
      reqConfig.__networkRetried = true;
      return api(reqConfig);
    }

    const status = error.response?.status;
    const url = String(error.config?.url || "");
    const isAuthAttempt = url.includes("/auth/login") || url.includes("/auth/verify");

    if (status === 401 && !isAuthAttempt) {
      clearPOSAuth();
      window.dispatchEvent(new CustomEvent("neverbe-pos-unauthorized"));
    }

    const retryAfterRaw = error.response?.headers?.["retry-after"];
    const retryAfterSec = retryAfterRaw ? parseInt(String(retryAfterRaw), 10) : NaN;
    const baseMessage =
      error.response?.data?.message ||
      error.response?.data?.error ||
      error.message ||
      "Network error";
    const message =
      status === 429 && Number.isFinite(retryAfterSec) && retryAfterSec > 0
        ? `${baseMessage} (Retry in ${retryAfterSec}s)`
        : baseMessage;
    console.error(`[API Error${status ? ` ${status}` : ""}]`, message);

    const enhancedError = new Error(message) as any;
    enhancedError.response = error.response;
    enhancedError.status = status;
    if (status === 403 && error.response?.data?.code === "REGION_BLOCKED") {
      enhancedError.isRegionBlocked = true;
    }
    if (Number.isFinite(retryAfterSec) && retryAfterSec > 0) {
      enhancedError.retryAfter = retryAfterSec;
    }
    return Promise.reject(enhancedError);
  },
);

export default api;
