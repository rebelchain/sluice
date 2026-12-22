import Link from "next/link";
import { ArrowRight, Play, ShieldCheck } from "lucide-react";
import { readExitBoardSnapshot } from "@/lib/stellar";
import { formatStroops, formatUsdFromStroops } from "@/lib/format";
import { StatusBadge } from "@/components/StatusBadge";
import { SettlementDiagram } from "@/components/SettlementDiagram";

export const dynamic = "force-dynamic";

const PROBLEMS = [
  {
    index: "01",
    title: "Slow issuer redemptions vs. -10.3% daily DEX loss",
    metric: "$3.5B–$4.9B RWA market · -$11,862 per $100k exit",
    why: "AMMs force LPs to park idle capital 24/7, leaving only $8.7M in thin liquidity. Every day you choose between T+1–T+3 bank wires or -10.3% Aquarius slippage (peaking on evenings & weekends, where Meridian 2026 shows >40% of Spiko redemptions occur).",
  },
  {
    index: "02",
    title: "Thin-DEX oracle manipulation",
    metric: "$10.2M–$10.97M YieldBlox incident (Feb 2026)",
    why: "Pricing RWA liquidations from a single thin spot market lets attackers move the quote cheaply and drain escrow value.",
  },
  {
    index: "03",
    title: "Silent insolvency after L1 issuer clawback",
    metric: "$537.86M Ondo USDY · AUTH_CLAWBACK_ENABLED",
    why: "Regulated Stellar assets let issuers pull tokens directly from smart contracts. Standard DeFi vaults never check real SAC balances, so orders keep settling against missing reserves.",
  },
] as const;

const SOLUTIONS = [
  {
    index: "01",
    title: "Just-In-Time Dutch Auction",
    spec: "0.5% → 8.0% discount (9950 → 9200 bps floor) · $0 parked USDC",
    detail:
      "Exits settle in 1 atomic transaction in ~5 seconds. Competing LPs stop the auction early near 0.5% discount, while the 8.0% floor caps worst-case slippage.",
  },
  {
    index: "02",
    title: "Dual-Oracle Price Guard",
    spec: "Reflector SEP-40 + Chainlink Proxy · ≤ 150 bps spread",
    detail:
      "Normalizes 14dp and 18dp external feeds into 7dp Stellar stroops and halts quotes automatically if feeds diverge > 150 bps or go stale > 90,000s.",
  },
  {
    index: "03",
    title: "2-Layer Clawback Safety Lock",
    spec: "Actual Vault Balance ≥ Owed to Sellers",
    detail:
      "Inline checks block trades on any shortfall, and anyone can call reconcile_and_trip() to freeze the protocol until reserves return to 100%.",
  },
] as const;

const PERSONAS = [
  {
    role: "Exit Sellers",
    subtitle: "Tokenized RWA holders",
    detail:
      "Convert regulated RWAs to USDC in 5 seconds, 24/7 — without waiting T+1–T+3 for bank rails or losing 10% to thin AMMs.",
  },
  {
    role: "Instant Buyers / Solvers",
    subtitle: "Market Makers & institutional LPs",
    detail:
      "Capture 0.5%–8.0% Dutch Auction spreads atomically with $0 parked USDC and zero impermanent loss.",
  },
  {
    role: "RWA Issuers",
    subtitle: "Compliance-first asset issuers",
    detail:
      "Deliver 24/7 secondary liquidity for holders while keeping full Layer-1 SAC clawback authority and provable vault solvency.",
  },
] as const;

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
            Stellar Soroban Protocol 30 · 24/7 Instant RWA Exit (T+0 in 5 Seconds)
          </span>
          <StatusBadge
            variant={isFrozen ? "frozen" : "active"}
            label={isFrozen ? "Protocol Frozen" : "Active — Reserves Verified"}
          />
        </div>

        <h1 className="text-[clamp(2rem,3.6vw,3.25rem)] leading-[1.08] tracking-[-0.025em] max-w-[24ch]">
          <span className="block font-light" style={{ color: "var(--ink-dim)" }}>
            24/7 instant RWA exits in 5 seconds.
          </span>
          <span className="block font-medium" style={{ color: "var(--ink)" }}>
            0.5%–8.0% Dutch Auction with SAC clawback protection.
          </span>
        </h1>

        <p
          className="max-w-[58ch] text-[0.906rem] leading-[1.6]"
          style={{ color: "var(--ink-secondary)" }}
        >
          Every day, RWA holders face a broken choice: wait T+1 to T+3 for issuer wires or lose
          -10.3% in thin Stellar DEX pools — a crunch that peaks on evenings and weekends, when
          Meridian 2026 data shows &gt;40% of Spiko redemptions happen. Sluice settles direct 1-tx
          USDC-for-RWA exits anchored to Reflector + Chainlink dual oracles and freezes
          automatically on any L1 issuer clawback.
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
        aria-label="Instant exit slippage comparison"
        className="rounded-[14px] p-5 sm:p-8"
        style={{
          backgroundColor: "var(--surface-subtle)",
          border: "1px solid var(--line)",
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
          <div className="flex items-center gap-2.5">
            <span className="sluice-tick" aria-hidden="true" />
            <span className="sluice-eyebrow">
              Empirical Benchmark · 100,000 USDY Instant Exit (24/7)
            </span>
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
              <span className="sluice-eyebrow">Aquarius Thin AMM</span>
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
              Selling 100,000 USDY into shallow $8.7M constant-product liquidity drains the pool
              and destroys NAV any day bank wires are slow or closed.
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
                0.5% → 8.0% Discount
              </span>
            </div>
            <p
              className="tabular-nums mt-3 text-[clamp(1.625rem,2.4vw,2.125rem)] font-medium leading-[1.1] tracking-[-0.02em]"
              style={{ color: "var(--accent)" }}
            >
              -$578{" "}
              <span className="text-[14px] font-normal" style={{ color: "var(--ink-secondary)" }}>
                at 0.50% start discount (9950 bps)
              </span>
            </p>
            <p className="mt-2 text-[13px] leading-[1.55]" style={{ color: "var(--ink-secondary)" }}>
              Anchored to live{" "}
              <span className="tabular-nums font-medium" style={{ color: "var(--ink)" }}>
                {snapshot.oraclePrice
                  ? formatUsdFromStroops(snapshot.oraclePrice.price, 5)
                  : "$0.99990"}
              </span>{" "}
              dual-oracle reference price. Direct LP fill in 1 atomic transaction with a hard 8.0%
              max discount floor (9200 bps).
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
            <p className="sluice-eyebrow">Vault Solvency Ratio</p>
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

      {/* First-Principles Section 1 & 2: The Problem (+ Why) -> The Solution (1-to-1) */}
      <section
        aria-label="Problem and solution mapping"
        className="grid grid-cols-1 lg:grid-cols-2 gap-6"
      >
        {/* The Problem (+ Why) */}
        <div
          className="rounded-[12px] p-5 sm:p-6 space-y-4"
          style={{
            backgroundColor: "var(--surface)",
            border: "1px solid var(--line)",
          }}
        >
          <div className="flex items-center gap-2.5">
            <span className="sluice-tick" aria-hidden="true" />
            <span className="sluice-eyebrow">The Problem &amp; Root Cause</span>
          </div>
          <h2
            className="text-[clamp(1.25rem,2vw,1.625rem)] font-medium leading-[1.15] tracking-[-0.02em]"
            style={{ color: "var(--ink)" }}
          >
            Why 24/7 RWA exits break on standard DeFi.
          </h2>
          <div className="divide-y" style={{ borderColor: "var(--line-subtle)" }}>
            {PROBLEMS.map((item) => (
              <div
                key={item.index}
                className="py-3.5 first:pt-1 last:pb-0 space-y-1"
                style={{ borderColor: "var(--line-subtle)" }}
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className="tabular-nums inline-flex h-5 min-w-[24px] items-center justify-center rounded-[3px] px-1 text-[11px] font-semibold"
                    style={{
                      backgroundColor: "var(--status-frozen-bg)",
                      color: "var(--status-frozen)",
                    }}
                  >
                    {item.index}
                  </span>
                  <h3 className="text-[14px] font-medium" style={{ color: "var(--ink)" }}>
                    {item.title}
                  </h3>
                </div>
                <p
                  className="tabular-nums font-mono text-[11.5px]"
                  style={{ color: "var(--ink-dim)" }}
                >
                  {item.metric}
                </p>
                <p className="text-[13px] leading-[1.55]" style={{ color: "var(--ink-secondary)" }}>
                  <strong style={{ color: "var(--ink)" }}>Why:</strong> {item.why}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* The Solution (1-to-1) */}
        <div
          className="rounded-[12px] p-5 sm:p-6 space-y-4"
          style={{
            backgroundColor: "var(--surface)",
            border: "1px solid var(--line-strong)",
          }}
        >
          <div className="flex items-center gap-2.5">
            <span className="sluice-tick" aria-hidden="true" />
            <span className="sluice-eyebrow">The Sluice Solution (1-to-1)</span>
          </div>
          <h2
            className="text-[clamp(1.25rem,2vw,1.625rem)] font-medium leading-[1.15] tracking-[-0.02em]"
            style={{ color: "var(--ink)" }}
          >
            Zero parked USDC. Dual oracles. Clawback lock.
          </h2>
          <div className="divide-y" style={{ borderColor: "var(--line-subtle)" }}>
            {SOLUTIONS.map((item) => (
              <div
                key={item.index}
                className="py-3.5 first:pt-1 last:pb-0 space-y-1"
                style={{ borderColor: "var(--line-subtle)" }}
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className="tabular-nums inline-flex h-5 min-w-[24px] items-center justify-center rounded-[3px] px-1 text-[11px] font-semibold"
                    style={{
                      backgroundColor: "var(--accent-text)",
                      color: "var(--accent-ink)",
                    }}
                  >
                    {item.index}
                  </span>
                  <h3 className="text-[14px] font-medium" style={{ color: "var(--ink)" }}>
                    {item.title}
                  </h3>
                </div>
                <p
                  className="tabular-nums font-mono text-[11.5px]"
                  style={{ color: "var(--accent-text)" }}
                >
                  {item.spec}
                </p>
                <p className="text-[13px] leading-[1.55]" style={{ color: "var(--ink-secondary)" }}>
                  {item.detail}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* First-Principles Section 3: Who It Is For */}
      <section
        aria-label="Who Sluice is built for"
        className="rounded-[12px] overflow-hidden"
        style={{
          backgroundColor: "var(--surface)",
          border: "1px solid var(--line)",
        }}
      >
        <div
          className="flex flex-wrap items-center justify-between gap-2 px-4 py-3.5 sm:px-5"
          style={{ borderBottom: "1px solid var(--line)" }}
        >
          <div className="flex items-center gap-2.5">
            <span className="sluice-tick" aria-hidden="true" />
            <span className="sluice-eyebrow">Who It Is For</span>
          </div>
          <span className="text-[12px]" style={{ color: "var(--ink-dim)" }}>
            Built for regulated institutional RWA flows
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x" style={{ borderColor: "var(--line)" }}>
          {PERSONAS.map((persona) => (
            <div
              key={persona.role}
              className="p-5 space-y-1.5"
              style={{ borderColor: "var(--line)" }}
            >
              <p className="sluice-eyebrow">{persona.subtitle}</p>
              <h3 className="text-[16px] font-medium" style={{ color: "var(--ink)" }}>
                {persona.role}
              </h3>
              <p className="text-[13px] leading-[1.55]" style={{ color: "var(--ink-secondary)" }}>
                {persona.detail}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Deterministic SVG Architecture Diagram */}
      <SettlementDiagram />
    </div>
  );
}
