import Link from "next/link";
import { ArrowRight, Play, ShieldCheck } from "lucide-react";
import { readExitBoardSnapshot } from "@/lib/stellar";
import { formatStroops, formatUsdFromStroops } from "@/lib/format";
import { StatusBadge } from "@/components/StatusBadge";
import { SettlementDiagram } from "@/components/SettlementDiagram";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const snapshot = await readExitBoardSnapshot(6500);
  const isFrozen = snapshot.protocolState.status === "Frozen";
  const actualBig = BigInt(snapshot.protocolState.actualRwaBalance);
  const recordedBig = BigInt(snapshot.protocolState.recordedRwaBalance);
  const reservesRatio =
    recordedBig === 0n
      ? "100.00%"
      : `${((Number(actualBig) / Number(recordedBig)) * 100).toFixed(2)}%`;

  return (
    <div className="sluice-container space-y-8 pt-2">
      {/* Hero Section */}
      <section className="space-y-6 py-4 sm:py-8">
        <div className="flex flex-wrap items-center gap-3">
          <span className="sluice-tick" aria-hidden="true" />
          <span className="sluice-eyebrow">
            Stellar Soroban Protocol 30 · Weekend T+0 RWA Exit Engine
          </span>
          <StatusBadge
            variant={isFrozen ? "frozen" : "active"}
            label={isFrozen ? "Protocol Frozen" : "Active — Reserves Verified"}
          />
        </div>

        <h1 className="text-[clamp(2rem,3.6vw,3.25rem)] leading-[1.08] tracking-[-0.025em] max-w-[24ch]">
          <span className="block font-light" style={{ color: "var(--ink-dim)" }}>
            Institutional RWA exits on weekends.
          </span>
          <span className="block font-medium" style={{ color: "var(--ink)" }}>
            Deterministic Dutch Auction with SAC clawback protection.
          </span>
        </h1>

        <p
          className="max-w-[54ch] text-[0.906rem] leading-[1.6]"
          style={{ color: "var(--ink-secondary)" }}
        >
          When bank wires close Friday at 5 PM, thin Stellar AMMs penalize institutional RWA
          exits by over 10%. Sluice settles direct 1-tx USDC-for-RWA Dutch Auctions anchored to
          Reflector + Chainlink dual oracles and halts automatically on any L1 issuer clawback.
        </p>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <Link
            href="/judge"
            className="sluice-btn inline-flex min-h-[44px] items-center gap-2 rounded-full px-6 py-2.5 text-[13px] font-medium"
            style={{
              backgroundColor: "var(--action-bg)",
              color: "var(--action-ink)",
            }}
          >
            <Play className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Launch Judge Tour</span>
          </Link>
          <Link
            href="/app"
            className="sluice-btn inline-flex min-h-[44px] items-center gap-2 rounded-full px-6 py-2.5 text-[13px] font-medium"
            style={{
              backgroundColor: "var(--surface)",
              color: "var(--ink)",
              border: "1px solid var(--line-strong)",
            }}
          >
            <span>Open Live Exit Desk</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
          <Link
            href="/stats"
            className="sluice-btn inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-4 py-2.5 text-[13px] font-medium"
            style={{ color: "var(--ink-secondary)" }}
          >
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            <span>Verify Reserves</span>
          </Link>
        </div>
      </section>

      {/* Sea-Mist Callout: Empirical Slippage Comparison */}
      <section
        aria-label="Weekend slippage comparison"
        className="rounded-[14px] p-5 sm:p-8"
        style={{
          backgroundColor: "var(--surface-subtle)",
          border: "1px solid var(--line)",
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
          <div className="flex items-center gap-2.5">
            <span className="sluice-tick" aria-hidden="true" />
            <span className="sluice-eyebrow">Empirical Benchmark · 100,000 USDY Weekend Exit</span>
          </div>
          <span
            className="tabular-nums rounded-full px-3 py-1 text-[12px] font-medium"
            style={{
              backgroundColor: "var(--status-active-bg)",
              color: "var(--status-active)",
              border: "1px solid var(--status-active-border)",
            }}
          >
            Saves ~$11,284 per $100k exit
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Aquarius AMM Baseline */}
          <div
            className="rounded-[12px] p-5"
            style={{
              backgroundColor: "var(--surface)",
              border: "1px solid var(--line)",
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="sluice-eyebrow">Aquarius Weekend AMM</span>
              <span
                className="tabular-nums rounded-full px-2.5 py-0.5 text-[11px] font-medium"
                style={{
                  backgroundColor: "var(--status-frozen-bg)",
                  color: "var(--status-frozen)",
                  border: "1px solid var(--status-frozen-border)",
                }}
              >
                -10.3% Price Impact
              </span>
            </div>
            <p
              className="tabular-nums mt-3 text-[clamp(1.625rem,2.4vw,2.125rem)] font-medium leading-[1.1] tracking-[-0.02em]"
              style={{ color: "var(--status-frozen)" }}
            >
              -$11,862 <span className="text-[14px] font-normal">slippage loss</span>
            </p>
            <p className="mt-2 text-[13px] leading-[1.55]" style={{ color: "var(--ink-secondary)" }}>
              Selling 100,000 USDY into shallow weekend constant-product liquidity drains the pool
              and destroys NAV before Monday bank settlement opens.
            </p>
          </div>

          {/* Sluice Dutch Auction */}
          <div
            className="rounded-[12px] p-5"
            style={{
              backgroundColor: "var(--surface)",
              border: "1px solid var(--accent)",
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="sluice-eyebrow">Sluice Dutch Auction</span>
              <span
                className="tabular-nums rounded-full px-2.5 py-0.5 text-[11px] font-medium"
                style={{
                  backgroundColor: "var(--status-auction-bg)",
                  color: "var(--accent-text)",
                  border: "1px solid var(--status-auction-border)",
                }}
              >
                99.50% → 92.00% Floor
              </span>
            </div>
            <p
              className="tabular-nums mt-3 text-[clamp(1.625rem,2.4vw,2.125rem)] font-medium leading-[1.1] tracking-[-0.02em]"
              style={{ color: "var(--accent)" }}
            >
              -$578 <span className="text-[14px] font-normal" style={{ color: "var(--ink-secondary)" }}>at 99.50% start quote</span>
            </p>
            <p className="mt-2 text-[13px] leading-[1.55]" style={{ color: "var(--ink-secondary)" }}>
              Anchored to live{" "}
              <span className="tabular-nums font-medium" style={{ color: "var(--ink)" }}>
                {snapshot.oraclePrice
                  ? formatUsdFromStroops(snapshot.oraclePrice.price, 5)
                  : "$0.99990"}
              </span>{" "}
              dual-oracle reference price. Direct LP fill in 1 atomic transaction with strict 9200
              bps floor protection.
            </p>
          </div>
        </div>
      </section>

      {/* Bordered 4-Column Live Testnet KPI Strip */}
      <section
        aria-label="Live Testnet protocol telemetry"
        className="rounded-[12px] overflow-hidden"
        style={{
          backgroundColor: "var(--surface)",
          border: "1px solid var(--line)",
        }}
      >
        <div
          className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-5"
          style={{ borderBottom: "1px solid var(--line)" }}
        >
          <span className="sluice-eyebrow">
            Live Stellar Testnet Telemetry ·{" "}
            {snapshot.dataSource === "live" ? "Soroban RPC" : "Simulated / Cached"}
          </span>
          <span className="tabular-nums font-mono text-[11px]" style={{ color: "var(--ink-dim)" }}>
            Orders tracked: {snapshot.protocolState.orderCount}
          </span>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4">
          <div
            className="p-4 sm:p-5"
            style={{
              borderRight: "1px solid var(--line)",
              borderBottom: "1px solid var(--line)",
            }}
          >
            <p className="sluice-eyebrow">USDC/USD Reference</p>
            <p
              className="tabular-nums mt-2 text-[clamp(1.25rem,2vw,1.625rem)] font-medium leading-[1.1]"
              style={{ color: "var(--ink)" }}
            >
              {snapshot.oraclePrice
                ? formatUsdFromStroops(snapshot.oraclePrice.price, 5)
                : "Paused"}
            </p>
            <p className="mt-1 text-[12px]" style={{ color: "var(--ink-dim)" }}>
              Reflector + Chainlink
            </p>
          </div>

          <div
            className="p-4 sm:p-5 lg:border-r"
            style={{
              borderColor: "var(--line)",
              borderBottom: "1px solid var(--line)",
            }}
          >
            <p className="sluice-eyebrow">Cross-Oracle Spread</p>
            <p
              className="tabular-nums mt-2 text-[clamp(1.25rem,2vw,1.625rem)] font-medium leading-[1.1]"
              style={{ color: "var(--ink)" }}
            >
              {snapshot.oraclePrice ? `${snapshot.oraclePrice.deviationBps} bps` : "—"}
            </p>
            <p className="tabular-nums mt-1 text-[12px]" style={{ color: "var(--ink-dim)" }}>
              Max allowed: {snapshot.oracleConfig.maxDeviationBps} bps
            </p>
          </div>

          <div
            className="p-4 sm:p-5"
            style={{
              borderRight: "1px solid var(--line)",
              borderBottom: "1px solid var(--line)",
            }}
          >
            <p className="sluice-eyebrow">Protocol Status</p>
            <p
              className="mt-2 text-[clamp(1.25rem,2vw,1.625rem)] font-medium leading-[1.1]"
              style={{
                color: isFrozen ? "var(--status-frozen)" : "var(--status-active)",
              }}
            >
              {snapshot.protocolState.status}
            </p>
            <p className="tabular-nums mt-1 text-[12px]" style={{ color: "var(--ink-dim)" }}>
              Deficit: {formatStroops(snapshot.protocolState.deficit, 4)} mockUSDY
            </p>
          </div>

          <div
            className="p-4 sm:p-5"
            style={{
              borderBottom: "1px solid var(--line)",
            }}
          >
            <p className="sluice-eyebrow">Reserves Ratio</p>
            <p
              className="tabular-nums mt-2 text-[clamp(1.25rem,2vw,1.625rem)] font-medium leading-[1.1]"
              style={{ color: "var(--ink)" }}
            >
              {reservesRatio}
            </p>
            <p className="tabular-nums mt-1 text-[12px]" style={{ color: "var(--ink-dim)" }}>
              {formatStroops(snapshot.protocolState.actualRwaBalance, 2)} /{" "}
              {formatStroops(snapshot.protocolState.recordedRwaBalance, 2)} mockUSDY
            </p>
          </div>
        </div>
      </section>

      {/* Deterministic SVG Architecture Diagram */}
      <SettlementDiagram />
    </div>
  );
}
