import Link from "next/link";
import { ArrowRight } from "lucide-react";

export default function HomePage() {
  return (
    <div className="sluice-container py-12 sm:py-20">
      <div
        className="rounded-[14px] p-8 sm:p-12"
        style={{
          backgroundColor: "var(--surface)",
          border: "1px solid var(--line)",
        }}
      >
        <div className="flex items-center gap-3">
          <span className="sluice-tick" aria-hidden="true" />
          <span className="sluice-eyebrow">Stellar Soroban Protocol 30 · Testnet</span>
        </div>

        <h1 className="mt-4 text-[clamp(2rem,3.6vw,3.25rem)] leading-[1.08] tracking-[-0.025em]">
          <span className="block font-light" style={{ color: "var(--ink-dim)" }}>
            Weekend T+0 RWA liquidity.
          </span>
          <span className="block font-medium" style={{ color: "var(--ink)" }}>
            Atomic settlement with clawback safety.
          </span>
        </h1>

        <p
          className="mt-4 max-w-[48ch] text-[0.906rem] leading-[1.6]"
          style={{ color: "var(--ink-secondary)" }}
        >
          Live dual-oracle quotes, linear Dutch Auction decay (9950 to 9200 bps), and
          real-time SAC reserve verification on Stellar Testnet.
        </p>

        <div className="mt-8 flex flex-wrap items-center gap-3">
          <Link
            href="/app"
            className="sluice-btn inline-flex min-h-[44px] items-center gap-2 rounded-full px-6 py-2.5 text-[13px] font-medium"
            style={{
              backgroundColor: "var(--action-bg)",
              color: "var(--action-ink)",
            }}
          >
            <span>Open Live Exit Desk</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </div>
  );
}
