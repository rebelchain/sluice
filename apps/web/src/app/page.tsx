import Link from "next/link";
import { ArrowRight, ChevronDown, Play } from "lucide-react";
import { SIMULATED_LABEL } from "@/demo/seed";
import { readExitBoardSnapshot } from "@/lib/stellar";
import { formatUsdFromStroops } from "@/lib/format";
import { StatusBadge } from "@/components/StatusBadge";
import { SettlementDiagram } from "@/components/SettlementDiagram";
import { ExitSimulator } from "@/components/ExitSimulator";
import { DemoVideoSection } from "@/components/DemoVideoSection";
import { TokenIcon, type AssetKey } from "@/components/TokenIcon";

export const dynamic = "force-dynamic";

const HERO_TILES: ReadonlyArray<{
  asset: AssetKey;
  title: string;
  caption: string;
}> = [
  { asset: "usdy", title: "Ondo USDY", caption: "Escrowed RWA (mockUSDY)" },
  { asset: "usdc", title: "Circle USDC", caption: "1-Tx Settlement Asset" },
  { asset: "stellar", title: "Stellar P30", caption: "~5s Atomic Finality" },
  { asset: "reflector", title: "Reflector", caption: "SEP-40 14dp Oracle" },
  { asset: "chainlink", title: "Chainlink", caption: "18dp Reference Feed" },
];

const HOW_IT_WORKS_STEPS = [
  {
    index: "01",
    title: "Open Exit",
    detail:
      "Lock your RWA token into sluice-settlement to open a 0.5% → 8.0% Dutch Auction anchored to dual oracles.",
  },
  {
    index: "02",
    title: "LP Fills",
    detail:
      "Competing buyers fill in 1 atomic transaction (~5s), forwarding exact USDC straight to your wallet.",
  },
  {
    index: "03",
    title: "Clawback Guard",
    detail:
      "If an issuer executes an L1 SAC clawback, a 2-layer safety lock freezes trades until vault solvency returns to 100%.",
  },
  {
    index: "04",
    title: "Zero Debt",
    detail:
      "Clean T+0 exit with $0 parked USDC, zero borrow interest, and zero liquidation cascades.",
  },
] as const;

const SUPPORTED_ASSETS: ReadonlyArray<{
  asset: AssetKey;
  symbol: string;
  issuer: string;
  status: string;
  live?: boolean;
  detail: string;
}> = [
  {
    asset: "usdy",
    symbol: "USDY",
    issuer: "Ondo Finance",
    status: "Live on Testnet as mockUSDY",
    live: true,
    detail: "Tokenized US Treasuries ($537.86M global) with L1 SAC clawback compliance.",
  },
  {
    asset: "usdc",
    symbol: "USDC",
    issuer: "Circle",
    status: "Settlement Asset",
    live: true,
    detail: "Direct 1-tx atomic payout currency on Stellar with $0 idle vault custody.",
  },
  {
    asset: "ustry",
    symbol: "USTRY",
    issuer: "Etherfuse",
    status: "Mainnet Group A · $12.05M",
    detail: "US Treasury Stablebond on Stellar compatible with permissionless SAC escrow.",
  },
  {
    asset: "cetes",
    symbol: "CETES",
    issuer: "Etherfuse",
    status: "Mainnet Group A · $3.7M",
    detail: "Mexican sovereign T-bill Stablebond transferable across Group A liquidity desks.",
  },
  {
    asset: "dejaaa",
    symbol: "deJAAA",
    issuer: "Centrifuge",
    status: "Mainnet Group A · ~$8.4M",
    detail: "Janus Henderson AAA CLO token targeted for Mainnet RWA NAV adapter rollout.",
  },
];

const FAQ_ITEMS = [
  {
    q: "Why not just swap on a DEX or AMM?",
    a: "Constant-product AMMs force LPs to park idle capital 24/7, leaving only ~$8.7M in shallow Stellar RWA liquidity. Exiting 100,000 USDY on Aquarius loses -$11,862 (-10.3% price impact), whereas Sluice starts at a 0.50% discount (-$578) with $0 parked USDC.",
  },
  {
    q: "How do LPs fill orders at 2 AM or on weekends?",
    a: "Meridian 2026 data shows >40% of Spiko T-bill redemptions happen on evenings and weekends when bank wires are closed. Because Sluice requires $0 parked pool capital, market makers keep capital productive elsewhere and fill orders just-in-time in 1 atomic Soroban transaction.",
  },
  {
    q: "What happens if an issuer claws back USDY from the contract?",
    a: "Regulated Stellar RWAs enable AUTH_CLAWBACK_ENABLED at Layer 1. Sluice checks Actual Vault Balance >= Owed to Sellers inline on every trade, and anyone can call reconcile_and_trip() to freeze the protocol in 1 block until the shortfall is replenished to 100%.",
  },
  {
    q: "Why dual oracles (Reflector + Chainlink)?",
    a: "Pricing exits from a single thin spot DEX invites manipulation (such as the $10.2M–$10.97M YieldBlox incident in Feb 2026). Sluice normalizes Reflector SEP-40 (14dp) and Chainlink Proxy (18dp) to 7dp and halts quotes if feeds diverge > 150 bps or go stale > 90,000s.",
  },
  {
    q: "What is live on Testnet today vs. Roadmap?",
    a: "Both Soroban Protocol 30 contracts, dual-oracle USDC/USD validation, clawback-enabled mockUSDY settlement, and the 4-stage zero-wallet Judge Tour (/judge) are 100% live on Stellar Testnet. Open-source LP Solver Bots, UI cancel_exit controls, and Mainnet RWA NAV feeds are next on our v2 Roadmap.",
  },
] as const;

export default async function HomePage() {
  const snapshot = await readExitBoardSnapshot(6500);
  const isFrozen = snapshot.protocolState.status === "Frozen";
  const liveOracleUsd = snapshot.oraclePrice
    ? formatUsdFromStroops(snapshot.oraclePrice.price, 5)
    : "$0.99990";
  const isCached = snapshot.dataSource === "simulated";
  const isPriceCached = isCached || snapshot.oraclePrice === null;

  return (
    <div className="sluice-container space-y-12 sm:space-y-16 pt-2 pb-6">
      {/* 1. Hero Section */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center py-4 sm:py-10">
        <div className="lg:col-span-7 space-y-6">
          <div className="flex flex-wrap items-center gap-3">
            <span className="sluice-tick" aria-hidden="true" />
            <span className="sluice-eyebrow">Stellar Soroban Protocol 30</span>
            <StatusBadge
              testId="home-protocol-status"
              simulated={isCached}
              variant={isFrozen ? "frozen" : "active"}
              label={isFrozen ? "Protocol Frozen" : "Active — Reserves Verified"}
            />
            {isCached && <StatusBadge variant="degraded" label={SIMULATED_LABEL} />}
          </div>

          <h1 className="text-[clamp(2.25rem,4.4vw,3.625rem)] leading-[1.04] tracking-[-0.03em]">
            <span className="block font-light" style={{ color: "var(--ink-dim)" }}>
              24/7 Instant RWA Exit.
            </span>
            <span className="block font-medium mt-1" style={{ color: "var(--ink)" }}>
              USDC in 5 seconds, not Monday.
            </span>
          </h1>

          <p
            className="max-w-[48ch] text-[0.95rem] leading-[1.6]"
            style={{ color: "var(--ink-secondary)" }}
          >
            Skip T+1–T+3 bank wires and -10.3% thin-DEX slippage with a 1-tx Dutch Auction
            anchored to Reflector + Chainlink dual oracles and protected by an automatic SAC
            clawback lock.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Link
              href="/judge"
              className="sluice-btn inline-flex min-h-[46px] items-center gap-2 rounded-full px-6 py-2.5 text-[13.5px] font-medium"
              style={{
                backgroundColor: "var(--action-bg)",
                color: "var(--action-ink)",
              }}
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Try Live Judge Tour</span>
            </Link>
            <Link
              href="/app"
              className="sluice-btn inline-flex min-h-[46px] items-center gap-2 rounded-full px-6 py-2.5 text-[13.5px] font-medium"
              style={{
                backgroundColor: "var(--surface)",
                color: "var(--ink)",
                border: "1px solid var(--line-strong)",
              }}
            >
              <span>Open Exit Desk</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>

        {/* Right: Tactile Token & Protocol Cluster */}
        <div className="lg:col-span-5">
          <div
            className="rounded-[14px] p-4 sm:p-5 space-y-3"
            style={{
              backgroundColor: "var(--surface)",
              border: "1px solid var(--line-strong)",
              boxShadow: "var(--shadow-deep)",
            }}
          >
            <div className="flex items-center justify-between gap-2 pb-1">
              <span className="sluice-eyebrow">Live Protocol Stack</span>
              <span
                data-testid="home-oracle-ref"
                data-demo={isPriceCached ? "simulated" : undefined}
                className="tabular-nums font-mono text-[11px]"
                style={{ color: "var(--ink-dim)" }}
              >
                Ref {liveOracleUsd} ·{" "}
                {snapshot.oraclePrice ? `${snapshot.oraclePrice.deviationBps} bps` : "0 bps"}
              </span>
            </div>
            {isPriceCached && <StatusBadge variant="degraded" label={SIMULATED_LABEL} />}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {HERO_TILES.map((tile, idx) => (
                <div
                  key={tile.asset}
                  className={`flex items-center gap-3 rounded-[10px] p-3 ${
                    idx === HERO_TILES.length - 1 ? "sm:col-span-2" : ""
                  }`}
                  style={{
                    backgroundColor: "var(--canvas)",
                    border: "1px solid var(--line)",
                  }}
                >
                  <TokenIcon asset={tile.asset} size="lg" />
                  <div className="min-w-0">
                    <p
                      className="text-[13.5px] font-medium truncate"
                      style={{ color: "var(--ink)" }}
                    >
                      {tile.title}
                    </p>
                    <p className="text-[11.5px] truncate" style={{ color: "var(--ink-dim)" }}>
                      {tile.caption}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 2. Embedded Product Walkthrough Video (Click-to-Play YouTube) */}
      <DemoVideoSection />

      {/* 3. Statement Band (Editorial Inline-Icon Sentence) */}
      <section
        aria-label="Product statement"
        className="rounded-[14px] px-5 py-7 sm:px-9 sm:py-10"
        style={{
          backgroundColor: "var(--surface)",
          border: "1px solid var(--line)",
        }}
      >
        <p
          className="text-[clamp(1.25rem,2.3vw,1.875rem)] font-normal leading-[1.35] tracking-[-0.02em]"
          style={{ color: "var(--ink)" }}
        >
          Sluice{" "}
          <span
            className="inline-flex items-center gap-1.5 align-middle rounded-full px-2.5 py-0.5 text-[0.82em] font-medium mx-0.5"
            style={{
              backgroundColor: "var(--canvas)",
              border: "1px solid var(--line-strong)",
            }}
          >
            <TokenIcon asset="sluice" size="xs" />
            <span>P30</span>
          </span>{" "}
          turns idle Treasury tokens{" "}
          <span
            className="inline-flex items-center gap-1.5 align-middle rounded-full px-2.5 py-0.5 text-[0.82em] font-medium mx-0.5"
            style={{
              backgroundColor: "var(--canvas)",
              border: "1px solid var(--line-strong)",
            }}
          >
            <TokenIcon asset="usdy" size="xs" roundedFull />
            <span>USDY</span>
          </span>{" "}
          into instant{" "}
          <span
            className="inline-flex items-center gap-1.5 align-middle rounded-full px-2.5 py-0.5 text-[0.82em] font-medium mx-0.5"
            style={{
              backgroundColor: "var(--canvas)",
              border: "1px solid var(--line-strong)",
            }}
          >
            <TokenIcon asset="usdc" size="xs" roundedFull />
            <span>USDC</span>
          </span>{" "}
          in 5 seconds{" "}
          <span style={{ color: "var(--ink-dim)" }}>
            without AMM slippage or hidden clawback risk.
          </span>
        </p>
      </section>

      {/* 3. Interactive Exit Simulator */}
      <ExitSimulator />

      {/* 4. How It Works (4 Visual Steps + Diagram) */}
      <section aria-label="How Sluice works" className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="sluice-tick" aria-hidden="true" />
              <span className="sluice-eyebrow">How It Works</span>
            </div>
            <h2
              className="mt-2 text-[clamp(1.5rem,2.5vw,2.125rem)] font-medium leading-[1.1] tracking-[-0.025em]"
              style={{ color: "var(--ink)" }}
            >
              Four deterministic steps. Zero pooled debt.
            </h2>
          </div>
          <Link
            href="/judge"
            className="inline-flex min-h-[44px] items-center gap-1.5 text-[13px] font-medium underline underline-offset-4"
            style={{ color: "var(--accent-text)" }}
          >
            <span>Execute all 4 steps live on Testnet</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {HOW_IT_WORKS_STEPS.map((step) => (
            <div
              key={step.index}
              className="rounded-[12px] p-5 space-y-2.5"
              style={{
                backgroundColor: "var(--surface)",
                border: "1px solid var(--line)",
              }}
            >
              <span
                className="tabular-nums inline-flex h-6 min-w-[28px] items-center justify-center rounded-[3px] px-1.5 text-[12px] font-semibold"
                style={{
                  backgroundColor: "var(--accent-text)",
                  color: "var(--accent-ink)",
                }}
              >
                {step.index}
              </span>
              <h3 className="text-[16px] font-medium" style={{ color: "var(--ink)" }}>
                {step.title}
              </h3>
              <p className="text-[13px] leading-[1.55]" style={{ color: "var(--ink-secondary)" }}>
                {step.detail}
              </p>
            </div>
          ))}
        </div>

        <SettlementDiagram />
      </section>

      {/* 5. Supported RWA Assets Grid */}
      <section aria-label="Supported RWA assets" className="space-y-5">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="sluice-tick" aria-hidden="true" />
            <span className="sluice-eyebrow">Supported RWA &amp; Settlement Assets</span>
          </div>
          <h2
            className="mt-2 text-[clamp(1.5rem,2.5vw,2.125rem)] font-medium leading-[1.1] tracking-[-0.025em]"
            style={{ color: "var(--ink)" }}
          >
            Built for regulated Stellar SAC Treasuries &amp; credit.
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
          {SUPPORTED_ASSETS.map((item) => (
            <div
              key={item.symbol}
              className="rounded-[12px] p-4 sm:p-5 flex flex-col justify-between gap-3"
              style={{
                backgroundColor: "var(--surface)",
                border: item.live ? "1px solid var(--line-strong)" : "1px solid var(--line)",
              }}
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <TokenIcon asset={item.asset} size="lg" />
                  <span
                    className="tabular-nums rounded-full px-2.5 py-0.5 text-[10.5px] font-medium"
                    style={{
                      backgroundColor: item.live ? "var(--status-active-bg)" : "var(--canvas)",
                      color: item.live ? "var(--status-active)" : "var(--ink-dim)",
                      border: item.live
                        ? "1px solid var(--status-active-border)"
                        : "1px solid var(--line)",
                    }}
                  >
                    {item.live ? "Live Testnet" : "Group A"}
                  </span>
                </div>

                <div>
                  <p className="text-[16px] font-medium" style={{ color: "var(--ink)" }}>
                    {item.symbol}
                  </p>
                  <p className="text-[12px]" style={{ color: "var(--ink-dim)" }}>
                    {item.issuer}
                  </p>
                </div>

                <p className="text-[12.5px] leading-[1.5]" style={{ color: "var(--ink-secondary)" }}>
                  {item.detail}
                </p>
              </div>

              <p
                className="tabular-nums pt-2 font-mono text-[11px]"
                style={{
                  color: item.live ? "var(--status-active)" : "var(--ink-dim)",
                  borderTop: "1px solid var(--line-subtle)",
                }}
              >
                {item.status}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* 6. Compact FAQ Accordion */}
      <section aria-label="Frequently asked questions" className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="sluice-tick" aria-hidden="true" />
              <span className="sluice-eyebrow">Key Questions</span>
            </div>
            <h2
              className="mt-2 text-[clamp(1.5rem,2.5vw,2.125rem)] font-medium leading-[1.1] tracking-[-0.025em]"
              style={{ color: "var(--ink)" }}
            >
              Architecture &amp; solvency FAQ.
            </h2>
          </div>
          <Link
            href="/stats"
            className="inline-flex min-h-[44px] items-center gap-1.5 text-[13px] font-medium underline underline-offset-4"
            style={{ color: "var(--ink-secondary)" }}
          >
            <span>Inspect live Proof of Reserves</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>

        <div
          className="rounded-[12px] divide-y overflow-hidden"
          style={{
            backgroundColor: "var(--surface)",
            border: "1px solid var(--line)",
            borderColor: "var(--line)",
          }}
        >
          {FAQ_ITEMS.map((item, idx) => (
            <details
              key={item.q}
              open={idx === 0}
              className="group"
              style={{ borderColor: "var(--line-subtle)" }}
            >
              <summary
                className="flex min-h-[52px] cursor-pointer list-none items-center justify-between gap-4 px-5 py-3.5 text-[14.5px] font-medium select-none"
                style={{ color: "var(--ink)" }}
              >
                <span>{item.q}</span>
                <ChevronDown
                  className="h-4 w-4 shrink-0 transition-transform duration-200 group-open:rotate-180"
                  style={{ color: "var(--ink-dim)" }}
                  aria-hidden="true"
                />
              </summary>
              <div
                className="px-5 pb-4 text-[13.5px] leading-[1.6] max-w-[78ch]"
                style={{ color: "var(--ink-secondary)" }}
              >
                {item.a}
              </div>
            </details>
          ))}
        </div>
      </section>
    </div>
  );
}
