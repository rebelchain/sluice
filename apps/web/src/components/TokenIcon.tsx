export type AssetKey =
  | "sluice"
  | "usdy"
  | "usdc"
  | "ustry"
  | "cetes"
  | "dejaaa"
  | "stellar"
  | "reflector"
  | "chainlink"
  | "aquarius";

type IconSize = "xs" | "sm" | "md" | "lg" | "xl";

interface AssetMeta {
  src: string;
  alt: string;
  symbol: string;
  darkPlate?: boolean;
  padded?: boolean;
}

export const ASSET_REGISTRY: Record<AssetKey, AssetMeta> = {
  sluice: {
    src: "/brand/sluice-mark.svg",
    alt: "Sluice",
    symbol: "SL",
  },
  usdy: {
    src: "/tokens/usdy.png",
    alt: "Ondo USDY",
    symbol: "USDY",
  },
  usdc: {
    src: "/tokens/usdc.svg",
    alt: "USDC",
    symbol: "USDC",
  },
  ustry: {
    src: "/tokens/ustry.png",
    alt: "Etherfuse USTRY",
    symbol: "USTRY",
  },
  cetes: {
    src: "/tokens/cetes.png",
    alt: "Etherfuse CETES",
    symbol: "CETES",
  },
  dejaaa: {
    src: "/tokens/dejaaa.png",
    alt: "Centrifuge deJAAA",
    symbol: "JAAA",
  },
  stellar: {
    src: "/protocols/stellar.svg",
    alt: "Stellar Soroban",
    symbol: "XLM",
    darkPlate: true,
    padded: true,
  },
  reflector: {
    src: "/protocols/reflector.png",
    alt: "Reflector Oracle",
    symbol: "RFL",
  },
  chainlink: {
    src: "/protocols/chainlink.svg",
    alt: "Chainlink Data Feeds",
    symbol: "LINK",
    padded: true,
  },
  aquarius: {
    src: "/protocols/aquarius.png",
    alt: "Aquarius AMM",
    symbol: "AQUA",
  },
};

const SIZE_MAP: Record<IconSize, { box: string; px: number; radius: string }> = {
  xs: { box: "h-[18px] w-[18px]", px: 18, radius: "rounded-[5px]" },
  sm: { box: "h-[22px] w-[22px]", px: 22, radius: "rounded-[6px]" },
  md: { box: "h-7 w-7", px: 28, radius: "rounded-[8px]" },
  lg: { box: "h-9 w-9", px: 36, radius: "rounded-[10px]" },
  xl: { box: "h-11 w-11", px: 44, radius: "rounded-[12px]" },
};

interface TokenIconProps {
  asset: AssetKey;
  size?: IconSize;
  roundedFull?: boolean;
  className?: string;
}

export function TokenIcon({
  asset,
  size = "sm",
  roundedFull = false,
  className = "",
}: TokenIconProps) {
  const meta = ASSET_REGISTRY[asset];
  const dims = SIZE_MAP[size];
  const radiusClass = roundedFull ? "rounded-full" : dims.radius;

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden ${dims.box} ${radiusClass} ${className}`}
      style={{
        backgroundColor: meta.darkPlate ? "#1E1915" : "#FFFFFF",
        border: "1px solid var(--line)",
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={meta.src}
        alt={meta.alt}
        width={dims.px}
        height={dims.px}
        loading="eager"
        decoding="async"
        className={`h-full w-full object-contain ${meta.padded ? "p-[3px]" : ""}`}
      />
    </span>
  );
}

interface AssetBadgeProps {
  asset: AssetKey;
  label: string;
  sublabel?: string;
  size?: IconSize;
  className?: string;
}

export function AssetBadge({
  asset,
  label,
  sublabel,
  size = "sm",
  className = "",
}: AssetBadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full px-2.5 py-1 text-[12.5px] font-medium whitespace-nowrap ${className}`}
      style={{
        backgroundColor: "var(--surface)",
        color: "var(--ink)",
        border: "1px solid var(--line-strong)",
      }}
    >
      <TokenIcon asset={asset} size={size} roundedFull />
      <span>{label}</span>
      {sublabel && (
        <span className="font-mono text-[10.5px]" style={{ color: "var(--ink-dim)" }}>
          {sublabel}
        </span>
      )}
    </span>
  );
}
