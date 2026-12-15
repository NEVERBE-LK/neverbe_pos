import React, { useState, useEffect, useRef } from "react";
import { IconArrowRight, IconEye, IconEyeOff } from "@tabler/icons-react";
import toast from "react-hot-toast";
import BrandLogo from "@/components/BrandLogo";
import { usePOSAuth } from "@/context/POSAuthContext";

export default function POSLoginPage() {
  const { loginWithCredentials } = usePOSAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    document.title = "neverbe. | POS Sign In";
    emailRef.current?.focus();
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) {
      toast.error("Please enter both email and password");
      return;
    }

    setSubmitting(true);
    try {
      await loginWithCredentials(email, password);

      try {
        const msgUint8 = new TextEncoder().encode(password);
        const hashBuffer = await crypto.subtle.digest("SHA-256", msgUint8);
        const hashArray = Array.from(new Uint8Array(hashBuffer));
        const hashHex = hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
        localStorage.setItem("neverbePOSUserPassHash", hashHex);
      } catch (hashError) {
        console.error("Failed to hash password locally:", hashError);
      }

      toast.success("Login successful!");
    } catch (error: any) {
      console.error("Login Error:", error);
      toast.error(error?.message || "Failed to login. Please check credentials.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-[calc(100dvh-var(--pos-titlebar-h,0px))] w-full bg-canvas flex flex-col items-center justify-center p-4 sm:p-6 font-sans text-text-main select-none">
      <div className="w-full max-w-[390px] bg-card rounded-2xl border border-card-border shadow-sm p-6 sm:p-8">
        <div className="mb-6">
          <BrandLogo variant="short" tone="dark" className="h-6 w-auto mb-5" />
          <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-text-muted font-mono m-0 mb-1">
            RETAIL COUNTER TERMINAL
          </p>
          <h1 className="text-xl font-bold tracking-tight text-text-main font-display m-0">
            POS Sign In
          </h1>
          <p className="text-xs text-text-sub mt-1 mb-0">
            Sign in with your terminal account.
          </p>
        </div>

        <form onSubmit={handleLogin} className="space-y-4">
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-semibold text-text-main">
              Email
            </label>
            <input
              ref={emailRef}
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="cashier@neverbe.lk"
              autoComplete="email"
              required
              className="w-full h-11 px-3.5 rounded-[10px] border border-border-strong bg-white text-text-main text-sm placeholder:text-text-muted focus:outline-none focus:border-brand focus:ring-2 focus:ring-brand/15 transition-all"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-semibold text-text-main">
              Password
            </label>
            <div className="relative">
              <input
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                autoComplete="current-password"
                required
                className="w-full h-11 pl-3.5 pr-11 rounded-[10px] border border-border-strong bg-white text-text-main text-sm placeholder:text-text-muted focus:outline-none focus:border-brand focus:ring-2 focus:ring-brand/15 transition-all"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-main transition-colors p-1 bg-transparent border-none cursor-pointer"
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <IconEyeOff size={18} /> : <IconEye size={18} />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full h-11 rounded-[10px] bg-brand hover:bg-brand-hover text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50 border-none mt-2"
          >
            {submitting ? (
              <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
            ) : (
              <>
                <span>Sign In</span>
                <IconArrowRight size={16} />
              </>
            )}
          </button>
        </form>
      </div>

      <p className="text-[11px] text-text-muted mt-5 mb-0 font-mono">
        &copy; {new Date().getFullYear()} neverbe. POS &middot; v{__APP_VERSION__}
      </p>
    </div>
  );
}
