import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { DEMO_MODE, SIMULATED_LABEL } from "@/demo/seed";
import { buildDemoSeedSnapshot, DEPLOYMENT, EXPLORER_BASE, readExitBoardSnapshot } from "@/lib/stellar";
import { formatStroops, formatUsdFromStroops, truncateAddress } from "@/lib/format";
import { reserveStatus } from "@/lib/reserve";
import { StatusBadge } from "@/components/StatusBadge";
import { SettlementDiagram } from "@/components/SettlementDiagram";
import { ExitSimulator } from "@/components/ExitSimulator";
import { DemoVideoSection } from "@/components/DemoVideoSection";
import { TokenIcon, type AssetKey } from "@/components/TokenIcon";

export const dynamic = "force-dynamic";

/** Icon tiles that hang beside the hero. Decorative; desktop only. */
const HANGERS = [
  { src: "/tokens/usdy.png", left: "calc(50% - clamp(410px, 37.9vw, 546px))", height: 330 },
  { src: "/protocols/stellar.svg", left: "calc(50% - clamp(440px, 31vw, 446px))", height: 130, dark: true },
  { src: "/brand/sluice-mark.svg", left: "calc(50% - clamp(400px, 29vw, 418px))", height: 500 },
  { src: "/protocols/reflector.png", left: "calc(50% + clamp(440px, 31vw, 446px))", height: 135 },
  { src: "/tokens/usdc.svg", left: "calc(50% + clamp(410px, 36vw, 518px))", height: 345 },
  { src: "/protocols/chainlink.svg", left: "calc(50% + clamp(400px, 29vw, 418px))", height: 510 },
] as const;

// Transactions recorded in deployments/testnet.json.
const PROOF_TXS = [
  { title: "Exit filled", hash: DEPLOYMENT.e2eVerification.txHashes.fillExit1 },
  { title: "Issuer clawback", hash: DEPLOYMENT.e2eVerification.txHashes.sacClawback },
  { title: "Protocol frozen", hash: DEPLOYMENT.e2eVerification.txHashes.reconcileAndTrip },
  { title: "Covered and reopened", hash: DEPLOYMENT.e2eVerification.txHashes.resumeAfterReconciliation },
];

// The measured cost of exiting 100,000 USDY: Aquarius pool vs. the auction's opening price.
const AQUARIUS_LOSS_USD = 11_862;
const SLUICE_LOSS_USD = 578;

function SectionTag({ n, label }: { n: string; label: string }) {
  return (
    <p className="sl-tag">
      <span>{n}</span>
      <span>{label}</span>
    </p>
  );
}

function StepCard({
  lead,
  title,
  dark,
  children,
}: {
  lead: string;
  title: string;
  dark?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className={`sl-card flex min-h-[320px] flex-col lg:min-h-[400px] ${dark ? "sl-dark" : ""}`}>
      <p className="text-[15px]" style={{ color: dark ? "var(--dark-muted)" : "var(--ink-secondary)" }}>
        {lead}
      </p>
      <h3 className="t-h3">{title}</h3>
      <div className="mt-auto pt-6">{children}</div>
    </div>
  );
}

function Row({ label, value, color }: { label: React.ReactNode; value: string; color?: string }) {
  return (
    <div className="flex items-center justify-between gap-3 py-3 text-[16px] [&+&]:border-t" style={{ borderColor: "var(--line-subtle)" }}>
      <span>{label}</span>
      <strong className="tabular-nums font-semibold" style={{ color }}>
        {value}
      </strong>
    </div>
  );
}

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
    a: "Both Soroban Protocol 30 contracts, dual-oracle USDC/USD validation, clawback-enabled mockUSDY settlement, and the 4-stage zero-wallet live demo (/judge) are 100% live on Stellar Testnet. Open-source LP Solver Bots, UI cancel_exit controls, and Mainnet RWA NAV feeds are next on our v2 Roadmap.",
  },
] as const;

export default async function HomePage() {
  const snapshot = await readExitBoardSnapshot(6500);
  const reserves = reserveStatus(snapshot.protocolState);
  const liveOracleUsd = snapshot.oraclePrice
    ? formatUsdFromStroops(snapshot.oraclePrice.price, 5)
    : "$0.99990";
  const isCached = snapshot.dataSource === "simulated";
  const isPriceCached = isCached || snapshot.oraclePrice === null;
  const sourcePrice = (raw: string | undefined) =>
    raw ? formatUsdFromStroops(raw, 5) : "Unavailable";
  const maxDriftPct = (snapshot.oracleConfig?.maxDeviationBps ?? 150) / 100;
  // The "How it works" cards always show the example order from the seed, never a live one.
  const example = buildDemoSeedSnapshot("example");
  const exampleOrder = example.orders.find((o) => o.status === "Open")!;

  return (
    <div className="pb-4">
      {/* 1. Hero */}
      <section className="relative -mt-[var(--nav-space)] overflow-hidden pb-4 pt-[calc(var(--nav-space)+50px)] text-center lg:pb-[70px] lg:pt-[calc(var(--nav-space)+40px)]">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 hidden lg:block">
          {HANGERS.map((item) => (
            <div
              key={item.src}
              className="absolute top-0 w-px"
              style={{ left: item.left, height: item.height, background: "var(--line-strong)" }}
            >
              <span
                className="absolute -bottom-[52px] -left-[29px] grid h-[58px] w-[58px] place-items-center rounded-[17px]"
                style={{
                  background: "dark" in item ? "var(--dark)" : "var(--inner)",
                  boxShadow: "var(--shadow-nav)",
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={item.src} alt="" width={36} height={36} className="h-9 w-9 rounded-[7px] object-contain" />
              </span>
            </div>
          ))}
        </div>

        <div className="sl-wrap relative">
          <p className="sl-tag">
            <span>Testnet</span>
            <span>{DEMO_MODE ? "4 stages, no wallet needed" : "Real transactions, no wallet needed"}</span>
          </p>
          <h1 className="t-display mt-[22px]">
            USDC in 5 seconds,
            <br />
            <span className="t-accent">not Monday</span>
          </h1>
          <p className="t-lead mx-auto mt-[22px] max-w-[560px]">
            Sell tokenized Treasuries any hour in one transaction. A Dutch auction finds the price,
            and a safety lock guards the vault.
          </p>
          <div className="mt-[30px] flex flex-wrap justify-center gap-3">
            <Link href="/judge" className="sluice-btn sl-btn sl-btn-primary">
              Try the live demo
            </Link>
            <Link href="/app" className="sluice-btn sl-btn sl-btn-soft">
              Open exit desk
            </Link>
          </div>
        </div>
      </section>

      {/* 2. How it works */}
      <section aria-label="How Sluice works" className="pt-12 lg:pt-10">
        <div className="sl-wrap">
          <div className="text-center">
            <SectionTag n="1" label="How it works" />
            <h2 className="t-h2 mt-[18px]">
              From locked asset
              <br />
              to USDC in one step
            </h2>
            <p className="t-lead mt-3.5">No pool to wait on, no debt to manage.</p>
          </div>

          <div data-testid="home-how-it-works" className="mt-10 grid gap-4 sm:grid-cols-2 lg:mt-14 lg:grid-cols-4">
            <StepCard lead="First, you" title="Open an exit">
              <div className="sl-inner">
                <p className="flex items-center gap-2.5 text-[16px]">
                  <TokenIcon asset="usdy" size="md" />
                  mockUSDY
                </p>
                <p className="t-big mt-3">{formatStroops(exampleOrder.rwaAmount, 2)}</p>
                <p className="text-[14px]" style={{ color: "var(--ink-secondary)" }}>
                  locked in the vault
                </p>
              </div>
            </StepCard>
            <StepCard lead="Then the price" title="Moves until sold">
              <div className="sl-inner">
                <svg viewBox="0 0 200 110" className="w-full" role="img" aria-label="The discount grows from 0.5% to 8% until a buyer fills">
                  <path d="M4 14 L196 92 L196 108 L4 108Z" fill="var(--accent)" opacity="0.14" />
                  <path d="M4 14 L196 92" stroke="var(--accent)" strokeWidth="3" fill="none" />
                  <circle cx="72" cy="42" r="7" fill="var(--ink)" />
                </svg>
                <p className="flex justify-between text-[14px]">
                  <span>0.5% off</span>
                  <span>8% off</span>
                </p>
              </div>
            </StepCard>
            <StepCard lead="A buyer" title="Fills in one go">
              <div className="sl-inner">
                <Row
                  label="You receive"
                  value={`+${formatStroops(example.quotes[exampleOrder.orderId].quoteAmount, 4)}`}
                  color="var(--status-active)"
                />
                <Row label="USDC parked" value="$0" />
                <Row label="Settles in" value="~5 s" />
              </div>
            </StepCard>
            <StepCard lead="If assets vanish" title="The vault locks" dark>
              <div className="rounded-[18px] p-[18px]" style={{ background: "var(--dark-inner)" }}>
                <StatusBadge variant="frozen" label="Protocol frozen" />
                <p className="t-big mt-3.5">8.00</p>
                <p className="text-[14px]" style={{ color: "var(--dark-muted)" }}>
                  of 10.00 owed, reopens at 100%
                </p>
              </div>
            </StepCard>
          </div>
          <p className="mt-3 text-center text-[14px]" style={{ color: "var(--ink-secondary)" }}>
            The figures on these four cards are an example, not live values.
          </p>

          <div className="mt-4">
            <SettlementDiagram />
          </div>
        </div>
      </section>

      {/* 3. Why not a DEX */}
      <section aria-label="Why not a DEX" className="sl-section">
        <div className="sl-wrap">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <SectionTag n="2" label="Why not a DEX" />
              <h2 className="t-h2 mt-[18px]">
                Keep more of
                <br />
                what you sell
              </h2>
            </div>
            <p className="t-lead max-w-[400px]">
              Exiting 100,000 USDY on a thin pool moves the price against you. An auction starts at
              a 0.50% discount.
            </p>
          </div>

          <div className="mt-8 grid gap-4 lg:mt-[52px] lg:grid-cols-[1.45fr_1fr]">
            <div className="sl-card">
              <h3 className="t-h3">Cost to exit 100,000 USDY</h3>
              <div className="sl-inner mt-[26px]">
                <p className="flex justify-between gap-3">
                  <span>Aquarius pool</span>
                  <strong className="tabular-nums" style={{ color: "var(--status-frozen)" }}>
                    -${AQUARIUS_LOSS_USD.toLocaleString("en-US")}
                  </strong>
                </p>
                <div className="mb-[26px] mt-2.5 h-[18px] rounded-full" style={{ background: "var(--status-frozen)" }} />
                <p className="flex justify-between gap-3">
                  <span>Sluice, opening price</span>
                  <strong className="tabular-nums" style={{ color: "var(--status-active)" }}>
                    -${SLUICE_LOSS_USD}
                  </strong>
                </p>
                <div className="mt-2.5 h-[18px] overflow-hidden rounded-full" style={{ background: "var(--canvas)" }}>
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${(SLUICE_LOSS_USD / AQUARIUS_LOSS_USD) * 100}%`, background: "var(--status-active)" }}
                  />
                </div>
              </div>
            </div>

            <div className="sl-card">
              <h3 className="t-h3">Two price sources</h3>
              <p className="mt-2" style={{ color: "var(--ink-secondary)" }}>
                Quotes stop if they drift more than {maxDriftPct}% apart.
              </p>
              <div className="sl-inner mt-5">
                <Row
                  label={
                    <span className="flex items-center gap-2.5">
                      <TokenIcon asset="reflector" size="md" />
                      Reflector
                    </span>
                  }
                  value={sourcePrice(snapshot.oraclePrice?.reflectorPrice)}
                />
                <Row
                  label={
                    <span className="flex items-center gap-2.5">
                      <TokenIcon asset="chainlink" size="md" />
                      Chainlink
                    </span>
                  }
                  value={sourcePrice(snapshot.oraclePrice?.chainlinkPrice)}
                />
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-2 text-[13px]" style={{ color: "var(--ink-secondary)" }}>
                <span>Testnet feed: USDC/USD.</span>
                <span
                  data-testid="home-oracle-ref"
                  data-demo={isPriceCached ? "simulated" : undefined}
                  className="tabular-nums font-mono text-[12px]"
                >
                  Ref {liveOracleUsd} ·{" "}
                  {snapshot.oraclePrice ? `${snapshot.oraclePrice.deviationBps} bps` : "0 bps"}
                </span>
                {isPriceCached && <StatusBadge variant="degraded" label={SIMULATED_LABEL} />}
              </div>
            </div>
          </div>

          <div className="mt-4">
            <ExitSimulator />
          </div>
        </div>
      </section>

      {/* 4. Safety lock */}
      <section aria-label="Safety lock" className="sl-section">
        <div className="sl-wrap grid items-center gap-8 lg:grid-cols-2 lg:gap-[72px]">
          <div
            data-testid="home-example-vault"
            className="sl-dark order-2 rounded-[34px] p-5 sm:p-[34px] lg:order-1"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="t-h3">Example vault</h3>
              <StatusBadge onDark variant="mismatch" label="Reserve mismatch" />
            </div>
            <div className="mb-3 mt-11 flex justify-between" style={{ color: "var(--dark-muted)" }}>
              <span>Held</span>
              <span>Owed</span>
            </div>
            <div className="flex justify-between">
              <span className="t-big">8.00</span>
              <span className="t-big">10.00</span>
            </div>
            <div className="mb-10 mt-[22px] h-4 overflow-hidden rounded-full" style={{ background: "var(--dark-track)" }}>
              <div className="h-full w-4/5 rounded-full" style={{ background: "var(--accent)" }} />
            </div>
            <div className="rounded-[18px] px-[18px] py-2" style={{ background: "var(--dark-inner)" }}>
              {[
                ["Issuer pulls back", "2.00"],
                ["Anyone can trigger the lock", "1 call"],
                ["New exits", "Refused"],
              ].map(([label, value]) => (
                <div key={label} className="flex justify-between gap-3 py-3 text-[16px] [&+&]:border-t" style={{ borderColor: "var(--dark-line)" }}>
                  <span>{label}</span>
                  <strong className="tabular-nums">{value}</strong>
                </div>
              ))}
            </div>
          </div>
          <div className="order-1 lg:order-2">
            <SectionTag n="3" label="Safety lock" />
            <h2 className="t-h2 my-[18px]">
              A clawback
              <br />
              cannot hide
            </h2>
            <p className="t-lead">
              Issuers of regulated assets can take tokens back. Sluice compares what the vault
              holds with what it owes on every trade and refuses to move when it falls short.
              Anyone can then freeze it.
            </p>
            <div className="mt-[22px] flex flex-wrap items-center gap-x-4 gap-y-1">
              <StatusBadge
                testId="home-protocol-status"
                simulated={isCached}
                variant={reserves.variant}
                label={reserves.label}
              />
              {isCached && <StatusBadge variant="degraded" label={SIMULATED_LABEL} />}
            </div>
            <p data-demo={isCached ? "simulated" : undefined} className="tabular-nums mt-2 text-[16px]">
              {isCached ? "Last known values: the vault holds " : "Right now the vault holds "}
              <strong className="font-semibold">{formatStroops(snapshot.protocolState.actualRwaBalance, 2)}</strong>
              {" and owes "}
              <strong className="font-semibold">{formatStroops(snapshot.protocolState.recordedRwaBalance, 2)}</strong>
              {" mockUSDY. "}
              <Link href="/stats" className="inline-flex min-h-[44px] items-center underline underline-offset-[3px]">
                Check the reserves
              </Link>
            </p>
          </div>
        </div>
      </section>

      {/* 5. On-chain proof */}
      <section aria-label="On-chain proof" className="sl-section">
        <div className="sl-wrap grid items-center gap-8 lg:grid-cols-2 lg:gap-[72px]">
          <div>
            <SectionTag n="4" label="On-chain proof" />
            <h2 className="t-h2 my-[18px]">
              Do not trust us.
              <br />
              Check it.
            </h2>
            <p className="t-lead">
              Every stage has a transaction on Stellar Testnet that you can open yourself.
            </p>
            <Link href="/judge" className="sluice-btn sl-btn sl-btn-primary mt-[26px]">
              Run it yourself
            </Link>
          </div>
          <div className="sl-card">
            <ul className="sl-inner">
              {PROOF_TXS.map((tx) => (
                <li key={tx.hash} className="[&+&]:border-t" style={{ borderColor: "var(--line-subtle)" }}>
                  <a
                    href={`${EXPLORER_BASE}/tx/${tx.hash}`}
                    target="_blank"
                    rel="noreferrer"
                    className="flex min-h-[60px] items-center justify-between gap-3 py-2.5"
                  >
                    <span>
                      <strong className="block text-[16px] font-semibold">{tx.title}</strong>
                      <span className="font-mono text-[12px] underline underline-offset-2" style={{ color: "var(--ink-secondary)" }}>
                        {truncateAddress(tx.hash, 8, 6)}
                      </span>
                    </span>
                    <StatusBadge variant="filled" label="Confirmed" />
                    <span className="sr-only">Opens Stellar Expert</span>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* 6. Video, supported assets, FAQ */}
      <div className="sl-section">
        <div className="sl-wrap">
          <DemoVideoSection />
        </div>
      </div>

      <section aria-label="Supported RWA assets" className="sl-section">
        <div className="sl-wrap">
          <p className="sl-tag">
            <span>Assets</span>
            <span>Supported RWA &amp; Settlement Assets</span>
          </p>
          <h2 className="t-h2 mt-[18px] max-w-[760px]">
            Built for regulated Stellar SAC Treasuries &amp; credit.
          </h2>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {SUPPORTED_ASSETS.map((item) => (
              <div key={item.symbol} className="flex flex-col justify-between gap-4 rounded-[28px] p-5" style={{ background: "var(--surface)" }}>
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <TokenIcon asset={item.asset} size="xl" />
                    <span
                      className="whitespace-nowrap rounded-full px-2.5 py-1 text-[12px] font-medium"
                      style={{
                        background: item.live ? "var(--status-active-bg)" : "var(--inner)",
                        color: item.live ? "var(--status-active)" : "var(--ink-secondary)",
                      }}
                    >
                      {item.live ? "Live Testnet" : "Group A"}
                    </span>
                  </div>
                  <div>
                    <h3 className="text-[20px] font-medium">{item.symbol}</h3>
                    <p className="text-[14px]" style={{ color: "var(--ink-secondary)" }}>
                      {item.issuer}
                    </p>
                  </div>
                  <p className="text-[14px] leading-[1.5]" style={{ color: "var(--ink-secondary)" }}>
                    {item.detail}
                  </p>
                </div>
                <p
                  className="border-t pt-2 font-mono text-[11px]"
                  style={{
                    color: item.live ? "var(--status-active)" : "var(--ink-secondary)",
                    borderColor: "var(--line-subtle)",
                  }}
                >
                  {item.status}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section aria-label="Frequently asked questions" className="sl-section">
        <div className="sl-wrap grid gap-8 lg:grid-cols-[1fr_1.5fr] lg:gap-14">
          <div>
            <p className="sl-tag">
              <span>FAQ</span>
              <span>Key Questions</span>
            </p>
            <h2 className="t-h2 mt-[18px]">Architecture &amp; solvency FAQ.</h2>
            <Link href="/stats" className="sluice-btn sl-btn sl-btn-soft mt-6">
              Inspect live Proof of Reserves
            </Link>
          </div>
          <div className="space-y-2.5">
            {FAQ_ITEMS.map((item, idx) => (
              <details key={item.q} open={idx === 0} className="group rounded-[18px]" style={{ background: "var(--surface)" }}>
                <summary className="flex min-h-[60px] cursor-pointer select-none list-none items-center justify-between gap-4 rounded-[18px] px-5 py-3.5 text-[17px] font-medium">
                  <span>{item.q}</span>
                  <ChevronDown className="h-5 w-5 shrink-0 transition-transform duration-200 group-open:rotate-180" aria-hidden="true" />
                </summary>
                <p className="px-5 pb-5 text-[15px] leading-[1.6]" style={{ color: "var(--ink-secondary)" }}>
                  {item.a}
                </p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* 7. Closing panel */}
      <section aria-label="Start the judge tour" className="sl-section">
        <div className="sl-wrap">
          <div className="sl-dark rounded-[36px] px-6 py-14 text-center lg:py-20">
            <h2 className="t-h2">
              Four stages.
              <br />
              {DEMO_MODE ? "No wallet." : "No wallet. Real Testnet."}
            </h2>
            <Link href="/judge" className="sluice-btn sl-btn mt-[30px]" style={{ background: "var(--dark-ink)", color: "var(--ink)" }}>
              Start the judge tour
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
