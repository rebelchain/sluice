export type BadgeVariant =
  | "active"
  | "auction"
  | "degraded"
  | "frozen"
  | "mismatch"
  | "filled"
  | "cancelled";

interface StatusBadgeProps {
  variant: BadgeVariant;
  label?: string;
  testId?: string;
  simulated?: boolean;
  /** For the dark panels, where the colours for light surfaces are too dim to read. */
  onDark?: boolean;
}

const VARIANT_CONFIG: Record<BadgeVariant, { defaultLabel: string; color: string; onDark: string }> = {
  active: { defaultLabel: "Reserves Verified", color: "var(--status-active)", onDark: "var(--status-active-on-dark)" },
  auction: { defaultLabel: "Auction Live", color: "var(--accent-text)", onDark: "var(--status-degraded-on-dark)" },
  degraded: {
    defaultLabel: "Oracle Degraded — Quotes Paused",
    color: "var(--status-degraded)",
    onDark: "var(--status-degraded-on-dark)",
  },
  frozen: {
    defaultLabel: "Protocol Frozen — Clawback Deficit Detected",
    color: "var(--status-frozen)",
    onDark: "var(--status-frozen-on-dark)",
  },
  mismatch: { defaultLabel: "Reserve Mismatch", color: "var(--status-frozen)", onDark: "var(--status-frozen-on-dark)" },
  filled: { defaultLabel: "Filled", color: "var(--status-active)", onDark: "var(--status-active-on-dark)" },
  cancelled: { defaultLabel: "Cancelled", color: "var(--ink-secondary)", onDark: "var(--dark-muted)" },
};

/** A coloured dot and the state in words, so that the meaning does not rest on the colour. */
export function StatusBadge({ variant, label, testId, simulated, onDark }: StatusBadgeProps) {
  const cfg = VARIANT_CONFIG[variant];
  return (
    <span
      data-testid={testId}
      data-demo={simulated ? "simulated" : undefined}
      className="tabular-nums inline-flex items-center gap-2 text-[14px] font-medium leading-[1.3] whitespace-nowrap"
      style={{ color: onDark ? cfg.onDark : cfg.color }}
    >
      <span aria-hidden="true" className="h-[9px] w-[9px] shrink-0 rounded-full bg-current" />
      <span>{label ?? cfg.defaultLabel}</span>
    </span>
  );
}
