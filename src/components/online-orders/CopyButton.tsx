import React, { useState, useRef, useEffect } from "react";
import { IconCopy, IconCheck } from "@tabler/icons-react";
import { showNotification } from "@/utils/toast";

interface CopyButtonProps {
  value?: string | number | null;
  label?: string;
  className?: string;
  size?: number;
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }
  if (typeof document !== "undefined") {
    try {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.setAttribute("readonly", "");
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(textarea);
      return ok;
    } catch {
      return false;
    }
  }
  return false;
}

export const CopyButton: React.FC<CopyButtonProps> = ({
  value,
  label = "Value",
  className = "",
  size = 13,
}) => {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const text = value === null || value === undefined ? "" : String(value).trim();
  if (!text) return null;

  const handleCopy = async (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopied(true);
      showNotification(`${label} copied`, "success");
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      timerRef.current = window.setTimeout(() => setCopied(false), 1500);
    } else {
      showNotification(`Could not copy ${label.toLowerCase()}`, "error");
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      aria-label={`Copy ${label}`}
      title={`Copy ${label}`}
      className={`inline-flex items-center justify-center p-1 rounded-md text-text-muted hover:text-text-main hover:bg-panel border border-transparent hover:border-card-border transition-colors cursor-pointer shrink-0 bg-transparent ${className}`}
    >
      {copied ? (
        <IconCheck size={size} className="text-emerald-600" />
      ) : (
        <IconCopy size={size} />
      )}
    </button>
  );
};
