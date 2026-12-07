/**
 * NEVERBE brand identity rendered via real transparent PNG assets.
 */
export interface BrandLogoProps {
  className?: string;
  variant?: "full" | "short";
  tone?: "dark" | "light" | "auto";
}

const ASSET_MAP = {
  short: {
    dark: "/brand/neverbe-mark-black.png",
    light: "/brand/neverbe-mark-white.png",
    width: 354,
    height: 256,
  },
  full: {
    dark: "/brand/neverbe-logo-black.png",
    light: "/brand/neverbe-logo-white.png",
    width: 1046,
    height: 200,
  },
} as const;

export default function BrandLogo({
  className = "",
  variant = "short",
  tone,
}: BrandLogoProps) {
  const asset = ASSET_MAP[variant];
  const resolvedTone =
    tone ?? (className.includes("text-white") ? "light" : "dark");
  const baseClass =
    variant === "short"
      ? `neverbe-brand-logo neverbe-brand-mark ${className}`.trim()
      : `neverbe-brand-logo ${className}`.trim();

  if (resolvedTone === "auto") {
    return (
      <>
        <img
          src={asset.dark}
          alt="neverbe."
          width={asset.width}
          height={asset.height}
          decoding="async"
          className={`${baseClass} dark:hidden`.trim()}
        />
        <img
          src={asset.light}
          alt="neverbe."
          width={asset.width}
          height={asset.height}
          decoding="async"
          className={`${baseClass} hidden dark:block`.trim()}
        />
      </>
    );
  }

  return (
    <img
      src={resolvedTone === "light" ? asset.light : asset.dark}
      alt="neverbe."
      width={asset.width}
      height={asset.height}
      decoding="async"
      className={baseClass}
    />
  );
}
