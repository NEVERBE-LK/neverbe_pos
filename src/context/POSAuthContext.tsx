import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import api from "@/lib/api";
import {
  clearPOSAuth,
  getPOSToken,
  getPOSUser,
  setPOSToken,
  setPOSUser,
  type StoredPOSUser,
} from "@/lib/authToken";
import { Spin } from "antd";
import toast from "react-hot-toast";

export type POSUser = StoredPOSUser;

interface POSAuthContextType {
  currentUser: POSUser | null;
  isLoading: boolean;
  loginWithCredentials: (email: string, password: string) => Promise<POSUser>;
  logout: () => Promise<void>;
}

const POSAuthContext = createContext<POSAuthContextType>({
  currentUser: null,
  isLoading: true,
  loginWithCredentials: async () => {
    throw new Error("POSAuthProvider not initialized");
  },
  logout: async () => {},
});

export const usePOSAuth = () => useContext(POSAuthContext);

const hasPOSPermission = (user: POSUser | null): boolean => {
  if (!user) return false;
  const role = (user.role || "").toLowerCase();
  const permissions = user.permissions || [];
  return role === "admin" || role === "superadmin" || permissions.includes("access_pos");
};

export const POSAuthProvider = ({
  children,
}: {
  children: React.ReactNode;
}) => {
  const [currentUser, setCurrentUser] = useState<POSUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const logout = useCallback(async () => {
    try {
      if (getPOSToken() && navigator.onLine) {
        await api.post("/api/v1/auth/logout").catch(() => {});
      }
    } finally {
      clearPOSAuth();
      setCurrentUser(null);
    }
  }, []);

  const loginWithCredentials = useCallback(
    async (email: string, password: string): Promise<POSUser> => {
      const response = await api.post("/api/v1/auth/login", { email, password });
      const token = response.data?.token;
      const userData: POSUser | undefined = response.data?.user;

      if (!token || !userData) {
        throw new Error("Invalid authentication response from server");
      }

      if (!hasPOSPermission(userData)) {
        clearPOSAuth();
        throw new Error("Access Denied: This account is not authorized to access the POS terminal.");
      }

      const role = (userData.role || "").toLowerCase();
      const permissions = userData.permissions || [];
      setPOSToken(token);
      setPOSUser(userData);
      localStorage.setItem("neverbePOSUserRole", role);
      localStorage.setItem("neverbePOSUserPermissions", JSON.stringify(permissions));
      setCurrentUser(userData);
      return userData;
    },
    [],
  );

  useEffect(() => {
    let active = true;

    const handleUnauthorized = () => {
      if (!active) return;
      clearPOSAuth();
      setCurrentUser(null);
    };
    window.addEventListener("neverbe-pos-unauthorized", handleUnauthorized);

    const bootstrap = async () => {
      const token = getPOSToken();
      const cachedUser = getPOSUser();

      if (!token) {
        clearPOSAuth();
        if (active) {
          setCurrentUser(null);
          setIsLoading(false);
        }
        return;
      }

      if (!navigator.onLine) {
        if (cachedUser && hasPOSPermission(cachedUser)) {
          if (active) setCurrentUser(cachedUser);
        } else {
          const cachedRole = (localStorage.getItem("neverbePOSUserRole") || "").toLowerCase();
          const permsRaw = localStorage.getItem("neverbePOSUserPermissions");
          const cachedPerms: string[] = permsRaw ? JSON.parse(permsRaw) : [];
          if (cachedRole === "admin" || cachedPerms.includes("access_pos")) {
            if (active) {
              setCurrentUser(
                cachedUser || {
                  userId: "offline",
                  username: "Operator",
                  email: "",
                  role: cachedRole,
                  permissions: cachedPerms,
                },
              );
            }
          } else {
            clearPOSAuth();
            if (active) setCurrentUser(null);
          }
        }
        if (active) setIsLoading(false);
        return;
      }

      try {
        const res = await api.get("/api/v1/auth/me");
        const userData: POSUser | undefined = res.data?.user || res.data;
        if (!active) return;

        if (!userData || !hasPOSPermission(userData)) {
          toast.error("Access Denied: This account is not authorized to access POS.");
          clearPOSAuth();
          setCurrentUser(null);
        } else {
          setPOSUser(userData);
          localStorage.setItem("neverbePOSUserRole", (userData.role || "").toLowerCase());
          localStorage.setItem(
            "neverbePOSUserPermissions",
            JSON.stringify(userData.permissions || []),
          );
          setCurrentUser(userData);
        }
      } catch (err: any) {
        if (!active) return;
        const status = err?.status || err?.response?.status;
        if (status === 401 || status === 403) {
          clearPOSAuth();
          setCurrentUser(null);
        } else if (cachedUser && hasPOSPermission(cachedUser)) {
          setCurrentUser(cachedUser);
        } else {
          toast.error("Failed to verify POS session with server.");
          clearPOSAuth();
          setCurrentUser(null);
        }
      } finally {
        if (active) setIsLoading(false);
      }
    };

    void bootstrap();

    return () => {
      active = false;
      window.removeEventListener("neverbe-pos-unauthorized", handleUnauthorized);
    };
  }, []);

  if (isLoading) {
    return (
      <div className="fixed inset-0 z-[9999] flex flex-col items-center justify-center bg-white/60 backdrop-blur-xl saturate-150 text-neutral-900">
        <Spin size="large" />
        <p className="mt-4 text-[11px] font-bold uppercase tracking-widest text-neutral-500 font-mono">
          Verifying POS Security Clearance...
        </p>
      </div>
    );
  }

  return (
    <POSAuthContext.Provider
      value={{ currentUser, isLoading, loginWithCredentials, logout }}
    >
      {children}
    </POSAuthContext.Provider>
  );
};
