export const STROOPS_PER_UNIT = 10_000_000n;

/**
 * Format a 7-decimal stroops integer string or bigint as a decimal string.
 */
export function formatStroops(
  raw: string | bigint,
  decimals = 4,
): string {
  const value = typeof raw === "bigint" ? raw : BigInt(raw || "0");
  const negative = value < 0n;
  const abs = negative ? -value : value;
  const whole = abs / STROOPS_PER_UNIT;
  const frac = abs % STROOPS_PER_UNIT;
  const fracStr = frac.toString().padStart(7, "0").slice(0, decimals);
  const formattedWhole = whole.toLocaleString("en-US");
  const sign = negative ? "-" : "";
  return decimals > 0 ? `${sign}${formattedWhole}.${fracStr}` : `${sign}${formattedWhole}`;
}

export function formatUsdFromStroops(raw: string | bigint, decimals = 4): string {
  return `$${formatStroops(raw, decimals)}`;
}

export function formatBpsAsPercent(bps: number): string {
  return `${(bps / 100).toFixed(2)}%`;
}

export function formatDiscountFromPar(bps: number): string {
  const diff = 10_000 - bps;
  if (diff <= 0) return "0.00%";
  return `-${(diff / 100).toFixed(2)}%`;
}

export function truncateAddress(addr: string, head = 6, tail = 4): string {
  if (!addr || addr.length <= head + tail + 3) return addr;
  return `${addr.slice(0, head)}…${addr.slice(-tail)}`;
}

export function formatDurationSeconds(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  if (s < 60) return `${s}s`;
  const mins = Math.floor(s / 60);
  const remSec = s % 60;
  if (mins < 60) return `${mins}m ${remSec.toString().padStart(2, "0")}s`;
  const hours = Math.floor(mins / 60);
  const remMin = mins % 60;
  return `${hours}h ${remMin.toString().padStart(2, "0")}m`;
}
