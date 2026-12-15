import React, { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  IconCopy,
  IconMaximize,
  IconMinimize,
  IconMinus,
  IconSquare,
  IconX,
} from "@tabler/icons-react";
import BrandLogo from "@/components/BrandLogo";
import {
  isTauriApp,
  syncAutoDetectedPrinterInBackground,
} from "@/lib/printer";

export default function DesktopTitlebar() {
  const desktop = isTauriApp();
  const [isMaximized, setIsMaximized] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    if (!desktop) return;

    const root = document.documentElement;
    root.classList.add("is-desktop-app");

    const win = getCurrentWindow();
    let unlistenResize: (() => void) | undefined;

    const syncWindowState = async () => {
      try {
        const [maxState, fsState] = await Promise.all([
          win.isMaximized(),
          win.isFullscreen(),
        ]);
        setIsMaximized(maxState);
        setIsFullscreen(fsState);
      } catch {
        // Ignore window state query errors
      }
    };

    void syncWindowState();
    win
      .onResized(() => {
        void syncWindowState();
      })
      .then((fn) => {
        unlistenResize = fn;
      })
      .catch(() => {});

    // Run silent background thermal printer detection on launch, focus, and periodically
    void syncAutoDetectedPrinterInBackground();
    const onFocus = () => {
      void syncAutoDetectedPrinterInBackground();
    };
    window.addEventListener("focus", onFocus);
    const detectTimer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void syncAutoDetectedPrinterInBackground();
      }
    }, 15000);

    const onContextMenu = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      const mod = e.ctrlKey || e.metaKey;

      if (e.key === "F11") {
        e.preventDefault();
        void win
          .isFullscreen()
          .then((fs) => win.setFullscreen(!fs))
          .then(() => syncWindowState())
          .catch(() => {});
        return;
      }

      if (
        e.key === "F5" ||
        (mod && (key === "r" || key === "p" || key === "s")) ||
        (e.altKey && (e.key === "ArrowLeft" || e.key === "ArrowRight"))
      ) {
        e.preventDefault();
      }
    };

    window.addEventListener("contextmenu", onContextMenu);
    window.addEventListener("keydown", onKeyDown);

    return () => {
      root.classList.remove("is-desktop-app");
      unlistenResize?.();
      window.clearInterval(detectTimer);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("contextmenu", onContextMenu);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [desktop]);

  if (!desktop) return null;

  const win = getCurrentWindow();

  const handleMinimize = () => {
    void win.minimize();
  };

  const handleToggleMaximize = () => {
    void win.toggleMaximize();
  };

  const handleToggleFullscreen = () => {
    void win
      .isFullscreen()
      .then((fs) => win.setFullscreen(!fs))
      .then(async () => {
        setIsFullscreen(await win.isFullscreen());
      })
      .catch(() => {});
  };

  const handleClose = () => {
    void win.close();
  };

  return (
    <header
      data-tauri-drag-region
      onDoubleClick={handleToggleMaximize}
      className="h-9 w-full bg-[#11261b] text-[#f7f6f2] border-b border-white/10 flex items-center justify-between px-3 shrink-0 select-none z-[2000] relative"
    >
      {/* Left: Brand Logo */}
      <div
        data-tauri-drag-region
        className="flex items-center gap-2.5 min-w-0"
      >
        <BrandLogo variant="short" tone="light" className="h-3.5 w-auto shrink-0" />
        <span
          data-tauri-drag-region
          className="font-display font-bold text-xs tracking-tight text-[#f7f6f2] truncate"
        >
          neverbe. POS
        </span>
        <span className="text-[10px] font-mono font-bold text-white/55">
          v{__APP_VERSION__}
        </span>
      </div>

      {/* Right: Native Window Controls */}
      <div
        data-tauri-drag-region="false"
        className="flex items-center h-full -mr-3"
      >
        <button
          type="button"
          onClick={handleToggleFullscreen}
          title={isFullscreen ? "Exit Fullscreen (F11)" : "Fullscreen Kiosk (F11)"}
          aria-label="Toggle Fullscreen"
          className="h-full w-10 flex items-center justify-center text-white/70 hover:text-white hover:bg-white/10 transition-colors bg-transparent border-none cursor-pointer"
        >
          {isFullscreen ? <IconMinimize size={14} /> : <IconMaximize size={14} />}
        </button>
        <button
          type="button"
          onClick={handleMinimize}
          title="Minimize"
          aria-label="Minimize Window"
          className="h-full w-10 flex items-center justify-center text-white/70 hover:text-white hover:bg-white/10 transition-colors bg-transparent border-none cursor-pointer"
        >
          <IconMinus size={14} />
        </button>
        <button
          type="button"
          onClick={handleToggleMaximize}
          title={isMaximized ? "Restore" : "Maximize"}
          aria-label="Maximize or Restore Window"
          className="h-full w-10 flex items-center justify-center text-white/70 hover:text-white hover:bg-white/10 transition-colors bg-transparent border-none cursor-pointer"
        >
          {isMaximized ? <IconCopy size={13} /> : <IconSquare size={13} />}
        </button>
        <button
          type="button"
          onClick={handleClose}
          title="Close POS"
          aria-label="Close Window"
          className="h-full w-11 flex items-center justify-center text-white/75 hover:text-white hover:bg-red-600 transition-colors bg-transparent border-none cursor-pointer"
        >
          <IconX size={15} />
        </button>
      </div>
    </header>
  );
}
