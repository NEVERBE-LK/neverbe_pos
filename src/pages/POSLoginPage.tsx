import React, { useState, useEffect, useRef, useMemo } from "react";
import {
  IconArrowRight,
  IconChevronDown,
  IconEye,
  IconEyeOff,
  IconKey,
  IconTrash,
} from "@tabler/icons-react";
import toast from "react-hot-toast";
import BrandLogo from "@/components/BrandLogo";
import { usePOSAuth } from "@/context/POSAuthContext";
import { getRememberMePreference, setPOSUserPassHash } from "@/lib/authToken";
import { isTauriApp } from "@/lib/printer";
import {
  deleteDesktopCredential,
  listDesktopCredentials,
  saveDesktopCredential,
  type SavedDesktopCredential,
} from "@/lib/desktopCredentials";

export default function POSLoginPage() {
  const { loginWithCredentials } = usePOSAuth();
  const desktopMode = isTauriApp();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(() => getRememberMePreference());
  const [saveDesktopLogin, setSaveDesktopLogin] = useState(true);
  const [savedCredentials, setSavedCredentials] = useState<SavedDesktopCredential[]>([]);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);
  const fieldContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    document.title = "neverbe. | POS Sign In";
    emailRef.current?.focus();

    if (!desktopMode) return;
    let active = true;
    void listDesktopCredentials().then((items) => {
      if (!active) return;
      setSavedCredentials(items);
    });
    return () => {
      active = false;
    };
  }, [desktopMode]);

  useEffect(() => {
    if (!suggestionsOpen) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (
        fieldContainerRef.current &&
        !fieldContainerRef.current.contains(event.target as Node)
      ) {
        setSuggestionsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, [suggestionsOpen]);

  const matchingSuggestions = useMemo(() => {
    if (!desktopMode || savedCredentials.length === 0) return [];
    const q = email.trim().toLowerCase();
    if (!q) return savedCredentials;
    return savedCredentials.filter(
      (item) =>
        item.email.toLowerCase().includes(q) ||
        (item.label || "").toLowerCase().includes(q),
    );
  }, [desktopMode, savedCredentials, email]);

  const handleSelectSuggestion = (entry: SavedDesktopCredential) => {
    setEmail(entry.email);
    setPassword(entry.password);
    setSuggestionsOpen(false);
  };

  const handleRemoveSuggestion = async (
    e: React.MouseEvent,
    entryEmail: string,
  ) => {
    e.stopPropagation();
    await deleteDesktopCredential(entryEmail);
    setSavedCredentials((prev) =>
      prev.filter((item) => item.email.toLowerCase() !== entryEmail.toLowerCase()),
    );
    toast.success("Removed saved login");
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) {
      toast.error("Please enter both email and password");
      return;
    }

    setSubmitting(true);
    try {
      const user = await loginWithCredentials(email, password, rememberMe);

      try {
        const msgUint8 = new TextEncoder().encode(password);
        const hashBuffer = await crypto.subtle.digest("SHA-256", msgUint8);
        const hashArray = Array.from(new Uint8Array(hashBuffer));
        const hashHex = hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
        setPOSUserPassHash(hashHex, rememberMe);
      } catch (hashError) {
        console.error("Failed to hash password locally:", hashError);
      }

      if (desktopMode && saveDesktopLogin) {
        await saveDesktopCredential(email, password, user.username || user.role);
      }

      toast.success("Login successful!");
    } catch (error: unknown) {
      console.error("Login Error:", error);
      const msg = error instanceof Error ? error.message : String(error);
      toast.error(msg || "Failed to login. Please check credentials.");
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

        <form onSubmit={handleLogin} autoComplete="on" className="space-y-4">
          <div ref={fieldContainerRef} className="flex flex-col gap-1.5 relative">
            <div className="flex items-center justify-between">
              <label htmlFor="pos-login-email" className="text-xs font-semibold text-text-main">
                Email
              </label>
              {desktopMode && savedCredentials.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSuggestionsOpen((prev) => !prev)}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand hover:underline bg-transparent border-none p-0 cursor-pointer"
                >
                  <IconKey size={13} />
                  <span>Saved logins ({savedCredentials.length})</span>
                  <IconChevronDown size={13} />
                </button>
              )}
            </div>
            <input
              id="pos-login-email"
              ref={emailRef}
              name="username"
              type="email"
              value={email}
              onFocus={() => {
                if (desktopMode && savedCredentials.length > 0) {
                  setSuggestionsOpen(true);
                }
              }}
              onChange={(e) => {
                const next = e.target.value;
                setEmail(next);
                if (desktopMode && savedCredentials.length > 0) {
                  setSuggestionsOpen(true);
                  const exactMatch = savedCredentials.find(
                    (c) => c.email.toLowerCase() === next.trim().toLowerCase(),
                  );
                  if (exactMatch && !password) {
                    setPassword(exactMatch.password);
                  }
                }
              }}
              placeholder="cashier@neverbe.lk"
              autoComplete="username"
              required
              className="w-full h-11 px-3.5 rounded-[10px] border border-border-strong bg-white text-text-main text-sm placeholder:text-text-muted focus:outline-none focus:border-brand focus:ring-2 focus:ring-brand/15 transition-all"
            />

            {desktopMode && suggestionsOpen && matchingSuggestions.length > 0 && (
              <div className="absolute top-full left-0 right-0 mt-1 z-30 rounded-xl border border-card-border bg-white shadow-lg overflow-hidden">
                <div className="px-3 py-1.5 bg-surface border-b border-card-border text-[10px] font-bold uppercase tracking-wider text-text-muted font-mono">
                  Saved Terminal Accounts
                </div>
                <div className="max-h-48 overflow-y-auto divide-y divide-card-border">
                  {matchingSuggestions.map((entry) => (
                    <div
                      key={entry.email}
                      role="button"
                      tabIndex={0}
                      onClick={() => handleSelectSuggestion(entry)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          handleSelectSuggestion(entry);
                        }
                      }}
                      className="flex items-center justify-between gap-2 px-3 py-2.5 hover:bg-surface cursor-pointer transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-text-main truncate m-0">
                          {entry.email}
                        </p>
                        <p className="text-[11px] text-text-muted truncate m-0 font-mono">
                          {entry.label ? `${entry.label} · ` : ""}••••••••
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => void handleRemoveSuggestion(e, entry.email)}
                        aria-label={`Remove saved login ${entry.email}`}
                        className="p-1.5 rounded-lg text-text-muted hover:text-red-600 hover:bg-red-50 bg-transparent border-none cursor-pointer shrink-0 transition-colors"
                      >
                        <IconTrash size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="pos-login-password" className="text-xs font-semibold text-text-main">
              Password
            </label>
            <div className="relative">
              <input
                id="pos-login-password"
                name="password"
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

          <div className="space-y-2.5 pt-0.5">
            {[
              {
                id: "pos-remember-me",
                checked: rememberMe,
                onChange: setRememberMe,
                title: "Remember me",
                subtitle: "Stay signed in until your session token expires",
                visible: true,
              },
              {
                id: "pos-save-desktop-login",
                checked: saveDesktopLogin,
                onChange: setSaveDesktopLogin,
                title: "Save password for desktop autofill",
                subtitle: "Suggest this account & password on next desktop sign-in",
                visible: desktopMode,
              },
            ]
              .filter((opt) => opt.visible)
              .map((opt) => (
                <label
                  key={opt.id}
                  htmlFor={opt.id}
                  className="flex items-start gap-2.5 cursor-pointer select-none group"
                >
                  <input
                    id={opt.id}
                    type="checkbox"
                    checked={opt.checked}
                    onChange={(e) => opt.onChange(e.target.checked)}
                    className="sr-only peer"
                  />
                  <span
                    aria-hidden="true"
                    className={`mt-0.5 w-[18px] h-[18px] rounded-full border-[1.5px] flex items-center justify-center shrink-0 transition-all peer-focus-visible:ring-2 peer-focus-visible:ring-brand/25 ${
                      opt.checked
                        ? "border-brand bg-brand"
                        : "border-border-strong bg-white group-hover:border-brand/60"
                    }`}
                  >
                    {opt.checked && (
                      <span className="w-2 h-2 rounded-full bg-white" />
                    )}
                  </span>
                  <span className="leading-tight">
                    <span className="block text-xs font-semibold text-text-main">
                      {opt.title}
                    </span>
                    <span className="block text-[11px] text-text-muted">
                      {opt.subtitle}
                    </span>
                  </span>
                </label>
              ))}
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
