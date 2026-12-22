"use client";

import { useMemo, useState } from "react";
import { TokenIcon } from "./TokenIcon";

// Empirical USDY reference & Aquarius single-side effective liquidity depth ($1.01025M)
// Calibrated to the verified 100,000 USDY ($115,561) benchmark:
// - Aquarius AMM impact = -10.3% (-$11,862 slippage loss)
// - Sluice start quote  = -0.50% (-$578 at 9950 bps; 8.00% hard floor at 9200 bps)
// - Net savings         = ~$11,284 on 100,000 USDY
const USDY_NAV_USD = 1.15561;
const AQUARIUS_EFFECTIVE_RESERVE_USD = 1_010_250;

const PRESET_AMOUNTS = [25_000, 100_000, 250_000, 500_000] as const;

function formatUsdWhole(val: number): string {
  return `$${Math.round(val).toLocaleString("en-US")}`;
}

export function ExitSimulator() {
  const [usdyAmount, setUsdyAmount] = useState<number>(100_000);

  const calc = useMemo(() => {
    const parUsd = usdyAmount * USDY_NAV_USD;
    const ammImpactRatio = parUsd / (AQUARIUS_EFFECTIVE_RESERVE_USD + parUsd);
    const ammImpactPct = ammImpactRatio * 100;
    const ammLossUsd = parUsd * ammImpactRatio;
    const ammReceivedUsd = parUsd - ammLossUsd;

    const sluiceStartCostUsd = parUsd * 0.005; // 0.50% (9950 bps)
    const sluiceStartReceivedUsd = parUsd - sluiceStartCostUsd;
    const sluiceFloorReceivedUsd = parUsd * 0.92; // 8.00% floor (9200 bps)

    const savedUsd = Math.max(0, ammLossUsd - sluiceStartCostUsd);

    return {
      parUsd,
      ammImpactPct,
      ammLossUsd,
      ammReceivedUsd,
      sluiceStartCostUsd,
      sluiceStartReceivedUsd,
      sluiceFloorReceivedUsd,
      savedUsd,
    };
  }, [usdyAmount]);

  return (
    <section
      aria-label="Interactive RWA Exit Simulator"
      className="rounded-[14px] p-5 sm:p-8 space-y-6"
      style={{
        backgroundColor: "var(--surface-subtle)",
        border: "1px solid var(--line)",
      }}
    >
      {/* Top Row: Eyebrow + Savings Callout Pill */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="sluice-tick" aria-hidden="true" />
            <span className="sluice-eyebrow">Interactive Exit Simulator · 24/7 T+0 Settlement</span>
          </div>
          <h2
            className="mt-2 text-[clamp(1.375rem,2.4vw,2rem)] font-medium leading-[1.1] tracking-[-0.025em]"
            style={{ color: "var(--ink)" }}
          >
            Compare instant exit payout before you sign.
          </h2>
        </div>

        <div
          className="rounded-full px-4 py-2 text-right"
          style={{
            backgroundColor: "var(--status-active-bg)",
            border: "1px solid var(--status-active-border)",
          }}
        >
          <span
            className="tabular-nums text-[13px] sm:text-[14px] font-semibold"
            style={{ color: "var(--status-active)" }}
          >
            You Save {formatUsdWhole(calc.savedUsd)}
          </span>
        </div>
      </div>

      {/* Slider Control Bar */}
      <div
        className="rounded-[12px] p-4 sm:p-5 space-y-4"
        style={{
          backgroundColor: "var(--surface)",
          border: "1px solid var(--line)",
        }}
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <label
            htmlFor="usdy-exit-slider"
            className="inline-flex items-center gap-2 text-[13px] font-medium"
            style={{ color: "var(--ink-secondary)" }}
          >
            <TokenIcon asset="usdy" size="sm" roundedFull />
            <span>Exit Size (USDY)</span>
          </label>

          <div className="text-right">
            <span
              className="tabular-nums text-[clamp(1.375rem,2.2vw,1.75rem)] font-medium tracking-[-0.02em]"
              style={{ color: "var(--ink)" }}
            >
              {usdyAmount.toLocaleString("en-US")} USDY
            </span>
            <span
              className="tabular-nums ml-2 font-mono text-[12px]"
              style={{ color: "var(--ink-dim)" }}
            >
              ({formatUsdWhole(calc.parUsd)} NAV)
            </span>
          </div>
        </div>

        <input
          id="usdy-exit-slider"
          type="range"
          min={10_000}
          max={500_000}
          step={5_000}
          value={usdyAmount}
          onChange={(e) => setUsdyAmount(Number(e.target.value))}
          aria-label="Exit amount in USDY"
          className="w-full h-2 rounded-full cursor-pointer accent-[#A86240]"
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-[11px]" style={{ color: "var(--ink-dim)" }}>
            Range: 10,000 – 500,000 USDY
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {PRESET_AMOUNTS.map((amt) => {
              const active = usdyAmount === amt;
              return (
                <button
                  key={amt}
                  type="button"
                  onClick={() => setUsdyAmount(amt)}
                  className="sluice-btn tabular-nums min-h-[44px] sm:min-h-[32px] rounded-full px-3 text-[12px] font-medium cursor-pointer"
                  style={{
                    backgroundColor: active ? "var(--action-bg)" : "var(--canvas)",
                    color: active ? "var(--action-ink)" : "var(--ink-secondary)",
                    border: active ? "1px solid var(--action-bg)" : "1px solid var(--line)",
                  }}
                >
                  {amt / 1_000}k USDY
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Side-by-Side Comparison Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Aquarius AMM Swap */}
        <div
          className="rounded-[12px] p-5 space-y-3"
          style={{
            backgroundColor: "var(--surface)",
            border: "1px solid var(--line)",
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <TokenIcon asset="aquarius" size="md" />
              <div>
                <p className="text-[14px] font-medium" style={{ color: "var(--ink)" }}>
                  Aquarius AMM Swap
                </p>
                <p className="text-[11.5px]" style={{ color: "var(--ink-dim)" }}>
                  Thin $8.7M constant-product pool
                </p>
              </div>
            </div>
            <span
              className="tabular-nums rounded-full px-2.5 py-1 text-[11px] font-medium"
              style={{
                backgroundColor: "var(--status-frozen-bg)",
                color: "var(--status-frozen)",
                border: "1px solid var(--status-frozen-border)",
              }}
            >
              -{calc.ammImpactPct.toFixed(1)}% Impact
            </span>
          </div>

          <div className="pt-1">
            <p className="sluice-eyebrow">Estimated USDC Received</p>
            <div className="mt-1.5 flex items-baseline justify-between gap-2">
              <p
                className="tabular-nums text-[clamp(1.5rem,2.4vw,2rem)] font-medium leading-[1.1]"
                style={{ color: "var(--ink-secondary)" }}
              >
                {formatUsdWhole(calc.ammReceivedUsd)}
              </p>
              <span
                className="tabular-nums text-[14px] font-medium"
                style={{ color: "var(--status-frozen)" }}
              >
                -{formatUsdWhole(calc.ammLossUsd)} lost
              </span>
            </div>
          </div>
        </div>

        {/* Sluice Dutch Auction */}
        <div
          className="rounded-[12px] p-5 space-y-3"
          style={{
            backgroundColor: "var(--surface)",
            border: "1.5px solid var(--accent)",
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <TokenIcon asset="sluice" size="md" />
              <div>
                <p className="text-[14px] font-medium" style={{ color: "var(--ink)" }}>
                  Sluice Dutch Auction
                </p>
                <p className="text-[11.5px]" style={{ color: "var(--ink-dim)" }}>
                  1-tx direct LP fill · ~5 seconds
                </p>
              </div>
            </div>
            <span
              className="tabular-nums rounded-full px-2.5 py-1 text-[11px] font-medium"
              style={{
                backgroundColor: "var(--status-auction-bg)",
                color: "var(--accent-text)",
                border: "1px solid var(--status-auction-border)",
              }}
            >
              0.5% Start · 8.0% Floor
            </span>
          </div>

          <div className="pt-1">
            <p className="sluice-eyebrow">Estimated USDC Received (at 0.5% start)</p>
            <div className="mt-1.5 flex items-baseline justify-between gap-2">
              <p
                className="tabular-nums text-[clamp(1.5rem,2.4vw,2rem)] font-medium leading-[1.1]"
                style={{ color: "var(--ink)" }}
              >
                {formatUsdWhole(calc.sluiceStartReceivedUsd)}
              </p>
              <span
                className="tabular-nums text-[14px] font-medium"
                style={{ color: "var(--accent-text)" }}
              >
                -{formatUsdWhole(calc.sluiceStartCostUsd)} fee
              </span>
            </div>
            <p className="tabular-nums mt-1.5 text-[12px]" style={{ color: "var(--ink-dim)" }}>
              Hard worst-case floor (9200 bps): {formatUsdWhole(calc.sluiceFloorReceivedUsd)} USDC
            </p>
          </div>
        </div>
      </div>

      {/* Bottom Summary Note */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] px-4 py-3 text-[13px]"
        style={{
          backgroundColor: "var(--surface)",
          border: "1px solid var(--line)",
          color: "var(--ink-secondary)",
        }}
      >
        <span className="inline-flex items-center gap-2">
          <TokenIcon asset="usdc" size="xs" roundedFull />
          <span>
            <strong style={{ color: "var(--ink)" }}>Why it saves {formatUsdWhole(calc.savedUsd)}:</strong>{" "}
            $0 parked USDC required, and competing LPs stop the auction early near 0.50%.
          </span>
        </span>
        <span className="tabular-nums font-mono text-[11px]" style={{ color: "var(--ink-dim)" }}>
          9950 → 9200 bps clamp
        </span>
      </div>
    </section>
  );
}
