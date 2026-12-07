import React, { useState, useEffect } from "react";
import { Modal, Input, Button } from "antd";
import { IconLock, IconMail } from "@tabler/icons-react";
import { usePOSAuth } from "@/context/POSAuthContext";
import api from "@/lib/api";
import toast from "react-hot-toast";

interface POSCredentialVerifyAndRequestAuthorizeFormProps {
  open: boolean;
  onCancel: () => void;
  onSuccess: () => void;
  title?: string;
  description?: string;
  requiredPermission?: string;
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
}: POSCredentialVerifyAndRequestAuthorizeFormProps) {
  const { currentUser } = usePOSAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  // Clear fields when modal opens
  useEffect(() => {
    if (open) {
      setEmail("");
      setPassword("");
    }
  }, [open]);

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
          requiredPermission,
        });

        if (response.data && response.data.success) {
          toast.success("Verification successful!");
          setPassword("");
          onSuccess();
        } else {
          throw new Error(response.data?.message || "Verification failed");
        }
      } else {
        // Offline: fallback to local SHA-256 hash check of current logged-in user if email matches
        const currentUserEmail = currentUser?.email || "";
        if (email.toLowerCase() !== currentUserEmail.toLowerCase()) {
          throw new Error("Offline authorization only supports the current logged-in user.");
        }

        const cachedHash = localStorage.getItem("neverbePOSUserPassHash");
        const cachedRole = localStorage.getItem("neverbePOSUserRole") || "";
        const cachedPermsRaw = localStorage.getItem("neverbePOSUserPermissions");
        const permissions: string[] = cachedPermsRaw ? JSON.parse(cachedPermsRaw) : [];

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
      open={open}
      onCancel={() => {
        setPassword("");
        onCancel();
      }}
      footer={null}
      width="min(480px, calc(100vw - 16px))"
      centered
      title={null}
      zIndex={3000}
      styles={{ body: { padding: 0 } }}
      className="pos-modal shadow-2xl"
    >
      <div className="border-b border-neutral-800 bg-neutral-950 text-white px-4 py-4 sm:px-6 sm:py-5">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 sm:w-10 sm:h-10 bg-neutral-800 rounded-xl flex items-center justify-center text-white shrink-0">
            <IconLock size={19} />
          </div>
          <div className="min-w-0">
            <span className="text-[10px] font-black uppercase tracking-[0.2em] text-neutral-400 block mb-0.5 font-mono">
              CLEARANCE OVERRIDE
            </span>
            <h3 className="text-base sm:text-lg font-black text-white leading-tight m-0 truncate">
              {title}
            </h3>
          </div>
        </div>
      </div>

      <div className="p-4 sm:p-6 space-y-4 max-h-[75dvh] overflow-y-auto">
        <p className="text-xs text-neutral-500 font-medium leading-relaxed">
          {description}
        </p>

        <div className="space-y-1.5">
          <label className="text-[10px] font-black text-neutral-500 uppercase tracking-widest ml-1 font-mono">
            Email Address
          </label>
          <Input
            size="large"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="admin@neverbe.com"
            prefix={<IconMail size={18} className="text-neutral-400 mr-2" />}
            className="h-12 rounded-xl border-neutral-200 font-medium"
          />
        </div>

        <div className="space-y-1.5">
          <label className="text-[10px] font-black text-neutral-500 uppercase tracking-widest ml-1 font-mono">
            Password
          </label>
          <Input.Password
            size="large"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            className="h-12 rounded-xl border-neutral-200 font-medium"
            onKeyDown={(e) => {
              if (e.key === "Enter") handleVerify();
            }}
          />
        </div>

        <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-3 border-t border-neutral-100">
          <Button
            onClick={() => {
              setPassword("");
              onCancel();
            }}
            className="h-10 sm:h-11 px-6 rounded-xl hover:bg-neutral-100 border-transparent text-neutral-600 font-bold text-xs uppercase tracking-wider w-full sm:w-auto"
          >
            Cancel
          </Button>
          <Button
            type="primary"
            loading={loading}
            onClick={handleVerify}
            className="h-10 sm:h-11 px-8 rounded-[10px] font-bold text-xs uppercase tracking-wider text-white !bg-[#183d2b] hover:!bg-[#112c1f] border-none shadow-sm w-full sm:w-auto"
          >
            Authorize
          </Button>
        </div>
      </div>
    </Modal>
  );
}
