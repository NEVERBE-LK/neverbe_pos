import React, { useState, useEffect, useRef } from "react";
import { Modal, Input, Button, type InputRef } from "antd";
import { IconLock, IconMail, IconX } from "@tabler/icons-react";
import { usePOSAuth } from "@/context/POSAuthContext";
import api from "@/lib/api";
import {
  getPOSUserPassHash,
  getPOSUserPermissions,
  getPOSUserRole,
} from "@/lib/authToken";
import toast from "react-hot-toast";
import { POS_FULLSCREEN_MODAL_PROPS } from "./fullscreenModalProps";

interface POSCredentialVerifyAndRequestAuthorizeFormProps {
  open: boolean;
  onCancel: () => void;
  onSuccess: () => void;
  title?: string;
  description?: string;
  requiredPermission?: string;
  lockToCurrentUser?: boolean;
}

async function hashPassword(password: string): Promise<string> {
  const msgUint8 = new TextEncoder().encode(password);
  const hashBuffer = await crypto.subtle.digest("SHA-256", msgUint8);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
}

export default function POSCredentialVerifyAndRequestAuthorizeForm({
  open,
  onCancel,
  onSuccess,
  title = "Verify Admin Credentials",
  description = "Please enter admin/authorized user credentials to authorize this action.",
  requiredPermission,
  lockToCurrentUser = false,
}: POSCredentialVerifyAndRequestAuthorizeFormProps) {
  const { currentUser } = usePOSAuth();
  const currentUserIdentifier = currentUser?.email || currentUser?.username || "";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const passwordInputRef = useRef<InputRef>(null);

  // Reset fields when modal opens and auto-focus password when locked to current user
  useEffect(() => {
    if (open) {
      setEmail(lockToCurrentUser ? currentUserIdentifier : "");
      setPassword("");
      if (lockToCurrentUser) {
        const timer = window.setTimeout(() => {
          passwordInputRef.current?.focus();
        }, 80);
        return () => window.clearTimeout(timer);
      }
    }
  }, [open, lockToCurrentUser, currentUserIdentifier]);

  const handleVerify = async () => {
    if (!email) {
      toast.error("Please enter email address");
      return;
    }
    if (!password) {
      toast.error("Please enter password");
      return;
    }

    setLoading(true);
    try {
      const isOnline = navigator.onLine;

      if (isOnline) {
        const response = await api.post("/api/v1/pos/auth/verify", {
          email,
          password,
          requiredPermission: requiredPermission || "",
        });

        if (response.data && response.data.success) {
          toast.success("Verification successful!");
          setPassword("");
          onSuccess();
        } else {
          throw new Error(response.data?.message || "Verification failed");
        }
      } else {
        // Offline: fallback to local SHA-256 hash check of current logged-in user if identifier matches
        if (email.toLowerCase() !== currentUserIdentifier.toLowerCase()) {
          throw new Error("Offline authorization only supports the current logged-in user.");
        }

        const cachedHash = getPOSUserPassHash();
        const cachedRole = getPOSUserRole();
        const permissions = getPOSUserPermissions();

        if (!cachedHash) {
          throw new Error("No offline password cache found. Please connect to the internet to verify.");
        }

        const role = cachedRole.toLowerCase();
        const hasPermission =
          role === "admin" ||
          role === "superadmin" ||
          (requiredPermission ? permissions.includes(requiredPermission) : false);

        if (role !== "admin" && role !== "superadmin" && requiredPermission && !hasPermission) {
          throw new Error(
            `Unauthorized: You lack the required permission '${requiredPermission}' to authorize this action.`,
          );
        }

        const inputHash = await hashPassword(password);
        if (inputHash === cachedHash) {
          toast.success("Verification successful (Offline)!");
          setPassword("");
          onSuccess();
        } else {
          throw new Error("Incorrect password");
        }
      }
    } catch (error: any) {
      console.error("Verification failed:", error);
      const friendlyMsg = error.response?.data?.message || error.message || "Verification failed.";
      toast.error(friendlyMsg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      {...POS_FULLSCREEN_MODAL_PROPS}
      open={open}
      onCancel={() => {
        setPassword("");
        onCancel();
      }}
      footer={null}
      closeIcon={null}
      title={null}
      zIndex={3000}
    >
      <div className="flex items-center justify-between gap-3 border-b border-white/15 bg-brand text-[#f7f6f2] px-4 py-4 sm:px-6 sm:py-5 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 sm:w-10 sm:h-10 bg-white/12 border border-white/20 rounded-[10px] flex items-center justify-center text-[#f7f6f2] shrink-0">
            <IconLock size={19} />
          </div>
          <div className="min-w-0">
            <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-white/75 block mb-0.5 font-mono">
              CLEARANCE OVERRIDE
            </span>
            <h3 className="text-base sm:text-lg font-bold text-[#f7f6f2] leading-tight m-0 truncate font-display">
              {title}
            </h3>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setPassword("");
            onCancel();
          }}
          aria-label="Close authorization"
          className="flex items-center justify-center w-8 h-8 rounded-full text-white/75 hover:text-white hover:bg-white/12 transition-colors cursor-pointer shrink-0 border-none bg-transparent"
        >
          <IconX size={20} />
        </button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto bg-canvas flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md bg-card border border-card-border rounded-2xl p-5 sm:p-6 space-y-4 shadow-xs">
        <p className="text-xs text-text-sub font-medium leading-relaxed">
          {description}
        </p>

        <div className="space-y-1.5">
          <label className="text-[10px] font-bold text-text-muted uppercase tracking-widest ml-1 font-mono">
            {lockToCurrentUser ? "Current User" : "Email Address"}
          </label>
          <Input
            size="large"
            type="email"
            value={email}
            onChange={(e) => {
              if (!lockToCurrentUser) setEmail(e.target.value);
            }}
            readOnly={lockToCurrentUser}
            disabled={lockToCurrentUser}
            placeholder="admin@neverbe.com"
            prefix={<IconMail size={18} className="text-text-muted mr-2" />}
            className="h-12 rounded-[10px] border-card-border font-medium"
          />
        </div>

        <div className="space-y-1.5">
          <label className="text-[10px] font-bold text-text-muted uppercase tracking-widest ml-1 font-mono">
            Password
          </label>
          <Input.Password
            ref={passwordInputRef}
            size="large"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            className="h-12 rounded-[10px] border-card-border font-medium"
            onKeyDown={(e) => {
              if (e.key === "Enter") handleVerify();
            }}
          />
        </div>

        <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-3 border-t border-card-border">
          <Button
            onClick={() => {
              setPassword("");
              onCancel();
            }}
            className="h-10 sm:h-11 px-6 rounded-[10px] hover:bg-panel border-border-strong text-text-sub font-bold text-xs uppercase tracking-wider w-full sm:w-auto"
          >
            Cancel
          </Button>
          <Button
            type="primary"
            loading={loading}
            onClick={handleVerify}
            className="h-10 sm:h-11 px-8 rounded-[10px] font-bold text-xs uppercase tracking-widest text-white !bg-brand hover:!bg-brand-hover border-none w-full sm:w-auto font-mono"
          >
            Authorize
          </Button>
        </div>
        </div>
      </div>
    </Modal>
  );
}
