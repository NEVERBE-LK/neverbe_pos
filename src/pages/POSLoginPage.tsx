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
    <div className="min-h-screen w-full bg-[#f4f3ef] flex flex-col items-center justify-center p-4 sm:p-6 font-sans text-[#111210] select-none">
      <div className="w-full max-w-[380px] bg-white rounded-2xl border border-[#e3dfd5] shadow-sm p-6 sm:p-8">
        <div className="mb-6">
          <div className="flex items-center gap-2.5 mb-5">
            <BrandLogo variant="short" className="h-6 w-auto text-black" />
            <span className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-widest bg-[#183d2b] text-white font-mono">
              POS · STUDIO
            </span>
          </div>
          <h1 className="text-xl font-bold tracking-tight text-neutral-950 m-0">
            POS Sign In
          </h1>
          <p className="text-xs text-neutral-500 mt-1 mb-0">
            Sign in with your terminal account.
          </p>
        </div>

        <form onSubmit={handleLogin} className="space-y-4">
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-semibold text-neutral-800">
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
              className="w-full h-11 px-3.5 rounded-[10px] border border-[#e3dfd5] bg-white text-[#111210] text-sm placeholder:text-[#757268] focus:outline-none focus:border-[#183d2b] focus:ring-1 focus:ring-[#183d2b] transition-all"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-semibold text-neutral-800">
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
                className="w-full h-11 pl-3.5 pr-11 rounded-[10px] border border-[#e3dfd5] bg-white text-[#111210] text-sm placeholder:text-[#757268] focus:outline-none focus:border-[#183d2b] focus:ring-1 focus:ring-[#183d2b] transition-all"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-700 transition-colors p-1 bg-transparent border-none cursor-pointer"
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <IconEyeOff size={18} /> : <IconEye size={18} />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full h-11 rounded-[10px] bg-[#183d2b] hover:bg-[#112c1f] text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50 border-none mt-2"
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

      <p className="text-[11px] text-neutral-400 mt-5 mb-0 font-mono">
        &copy; {new Date().getFullYear()} neverbe. POS &middot; v{__APP_VERSION__}
      </p>
    </div>
  );
}
