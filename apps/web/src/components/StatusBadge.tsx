import { ShieldCheck, Clock, AlertTriangle, OctagonAlert, CheckCircle2, XCircle } from "lucide-react";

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
}

const VARIANT_CONFIG: Record<
  BadgeVariant,
  {
    defaultLabel: string;
    color: string;
    bg: string;
    border: string;
    Icon: typeof ShieldCheck;
  }
> = {
  active: {
    defaultLabel: "Active — Reserves Verified",
    color: "var(--status-active)",
    bg: "var(--status-active-bg)",
    border: "var(--status-active-border)",
    Icon: ShieldCheck,
  },
  auction: {
    defaultLabel: "Auction Live",
    color: "var(--accent-text)",
    bg: "var(--status-auction-bg)",
    border: "var(--status-auction-border)",
    Icon: Clock,
  },
  degraded: {
    defaultLabel: "Oracle Degraded — Quotes Paused",
    color: "var(--status-degraded)",
    bg: "var(--status-degraded-bg)",
    border: "var(--status-degraded-border)",
    Icon: AlertTriangle,
  },
  frozen: {
    defaultLabel: "Protocol Frozen — Clawback Deficit Detected",
    color: "var(--status-frozen)",
    bg: "var(--status-frozen-bg)",
    border: "var(--status-frozen-border)",
    Icon: OctagonAlert,
  },
  mismatch: {
    defaultLabel: "Reserve Mismatch",
    color: "var(--status-frozen)",
    bg: "var(--status-frozen-bg)",
    border: "var(--status-frozen-border)",
    Icon: AlertTriangle,
  },
  filled: {
    defaultLabel: "Filled",
    color: "var(--status-active)",
    bg: "var(--status-active-bg)",
    border: "var(--status-active-border)",
    Icon: CheckCircle2,
  },
  cancelled: {
    defaultLabel: "Cancelled",
    color: "var(--ink-secondary)",
    bg: "var(--canvas)",
    border: "var(--line-strong)",
    Icon: XCircle,
  },
};

export function StatusBadge({ variant, label, testId, simulated }: StatusBadgeProps) {
  const cfg = VARIANT_CONFIG[variant];
  const Icon = cfg.Icon;
  return (
    <span
      data-testid={testId}
      data-demo={simulated ? "simulated" : undefined}
      className="tabular-nums inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-medium leading-none whitespace-nowrap"
      style={{
        color: cfg.color,
        backgroundColor: cfg.bg,
        border: `1px solid ${cfg.border}`,
      }}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{label ?? cfg.defaultLabel}</span>
    </span>
  );
}
