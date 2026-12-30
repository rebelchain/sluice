"use client";

// Pieces shared by the exit desk and the reserves page.
import { useEffect, type CSSProperties, type ReactNode } from "react";
import { AlertTriangle, ChevronDown, OctagonAlert, RefreshCw } from "lucide-react";
import { DEMO_MODE, SIMULATED_LABEL } from "@/demo/seed";
import type { ExitBoardSnapshot } from "@/lib/stellar";
import { Lines } from "./Lines";

export const muted: CSSProperties = { color: "var(--ink-secondary)" };
/** The place in the page's opening sequence. */
export const after = (ms: number) => ({ "--d": `${ms}ms` }) as CSSProperties;

/** Stands in until the first reading arrives. None of its figures may be shown. */
export const WAITING: ExitBoardSnapshot = {
  dataSource: "live",
  fallbackReason: null,
  fetchedAt: 0,
  oracleHealth: "Healthy",
  oracleErrorReason: null,
  oraclePrice: null,
  oracleConfig: {
    reflector: "",
    reflectorAsset: "",
    chainlinkProxy: "",
    maxStaleness: 0,
    maxDeviationBps: 150,
    weekendMode: false,
    weekendHaircutBps: 0,
  },
  protocolState: {
    status: "Active",
    recordedRwaBalance: "0",
    actualRwaBalance: "0",
    deficit: "0",
    orderCount: 0,
    allowlistEnabled: false,
    lastTripAt: 0,
  },
  orders: [],
  quotes: {},
};

/**
 * Hands the reading to the page when the server's read ends. The page itself stays mounted. A read
 * that fails, as when the connection drops before the data is in, is reported so it can be redone.
 */
export function Arrive<T>({
  pending,
  onArrive,
  onFail,
}: {
  pending: Promise<T>;
  onArrive: (value: T) => void;
  onFail: () => void;
}) {
  useEffect(() => {
    let mounted = true;
    void pending.then(
      (value) => mounted && onArrive(value),
      () => mounted && onFail(),
    );
    return () => {
      mounted = false;
    };
    // The promise is the only thing that can change what arrives.
  }, [pending]);
  return null;
}

export function PageHead({
  tag,
  note,
  lines,
  lead,
  badge,
  retry,
  busy,
  onRefresh,
}: {
  tag: string;
  note: string;
  lines: [string, string];
  lead: string;
  badge: ReactNode;
  retry: boolean;
  busy: boolean;
  onRefresh: () => void;
}) {
  return (
    <header className="flex flex-col gap-6 pt-6 lg:flex-row lg:items-end lg:justify-between lg:pt-10">
      <div>
        <p className="sl-tag sl-enter" style={after(80)}>
          <span>{tag}</span>
          <span>{note}</span>
        </p>
        <h1 className="t-h2 sl-enter-lines mt-[18px]">
          <Lines
            lines={[lines[0], <span key="accent" className="t-accent">{lines[1]}</span>]}
            delays={[140, 220]}
          />
        </h1>
        <p className="t-lead sl-enter mt-3.5 max-w-[560px]" style={after(320)}>
          {lead}
        </p>
      </div>
      <div className="sl-enter flex min-h-[48px] flex-wrap items-center gap-4" style={after(380)}>
        {badge}
        <button type="button" onClick={onRefresh} hidden={DEMO_MODE} disabled={busy} className="sluice-btn sl-btn sl-btn-soft">
          <RefreshCw className={`h-4 w-4 ${busy ? "animate-spin" : ""}`} aria-hidden="true" />
          {busy ? "Reading…" : retry ? "Try again" : "Refresh"}
        </button>
      </div>
    </header>
  );
}

export function FrozenBanner({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div
      data-testid="banner-protocol-frozen"
      role="alert"
      className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-[18px] px-4 py-3.5 sm:px-5"
      style={{ backgroundColor: "var(--status-frozen-bg)", color: "var(--status-frozen)" }}
    >
      <div className="flex items-start gap-3">
        <OctagonAlert className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
        <div>
          <p className="text-[15px] font-medium">Protocol Frozen — Clawback Deficit Detected</p>
          <p className="tabular-nums mt-0.5 text-[14px]">{children}</p>
        </div>
      </div>
      {action}
    </div>
  );
}

export function FallbackBanner({ reason, busy, onRetry }: { reason: string | null; busy: boolean; onRetry: () => void }) {
  return (
    <div
      data-testid="banner-rpc-fallback"
      role="status"
      className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-[18px] px-4 py-3 sm:px-5"
      style={{ backgroundColor: "var(--status-degraded-bg)", color: "var(--status-degraded)" }}
    >
      <div className="flex min-w-0 items-center gap-2.5 text-[14px]">
        <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="[overflow-wrap:anywhere]">
          <strong>{SIMULATED_LABEL}</strong> — Displaying deterministic Testnet seed (
          {reason ?? "Soroban RPC temporarily unreachable"}).
        </span>
      </div>
      <button type="button" onClick={onRetry} hidden={DEMO_MODE} disabled={busy} className="sluice-btn sl-btn sl-btn-primary">
        <RefreshCw className={`h-4 w-4 ${busy ? "animate-spin" : ""}`} aria-hidden="true" />
        {busy ? "Retrying…" : "Retry Live RPC"}
      </button>
    </div>
  );
}

export function Details({ children }: { children: ReactNode }) {
  return (
    <details className="group mt-3">
      <summary
        className="flex min-h-[44px] w-fit cursor-pointer list-none items-center gap-2 rounded-[12px] text-[15px] font-medium [&::-webkit-details-marker]:hidden"
        style={muted}
      >
        Technical details
        <ChevronDown className="h-4 w-4 shrink-0 transition-transform duration-200 group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="space-y-2 pb-2 pt-1 text-[14px] leading-[1.6] [overflow-wrap:anywhere]" style={muted}>
        {children}
      </div>
    </details>
  );
}
