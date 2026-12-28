import { formatDurationSeconds, formatUsdFromStroops } from "@/lib/format";
import type { OracleConfigSnapshot, OracleHealthLabel, OraclePriceSnapshot } from "@/lib/stellar";
import { StatusBadge } from "./StatusBadge";
import { TokenIcon } from "./TokenIcon";

interface OracleHealthStripProps {
  oracleHealth: OracleHealthLabel;
  oracleErrorReason: string | null;
  oraclePrice: OraclePriceSnapshot | null;
  oracleConfig: OracleConfigSnapshot;
  nowSecs: number;
  simulated: boolean;
}

export function OracleHealthStrip({
  oracleHealth,
  oracleErrorReason,
  oraclePrice,
  oracleConfig,
  nowSecs,
  simulated,
}: OracleHealthStripProps) {
  const feedAgeSecs = oraclePrice ? Math.max(0, nowSecs - oraclePrice.timestamp) : null;
  const spreadBps = oraclePrice ? oraclePrice.deviationBps : null;

  return (
    <section
      data-testid="oracle-health-strip"
      data-demo={simulated ? "simulated" : undefined}
      aria-label="Dual-Oracle Health"
      className="rounded-[12px] overflow-hidden"
      style={{
        backgroundColor: "var(--surface)",
        border: "1px solid var(--line)",
      }}
    >
      {/* Strip header */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-5"
        style={{ borderBottom: "1px solid var(--line)" }}
      >
        <div className="flex items-center gap-2.5">
          <span className="sluice-tick" aria-hidden="true" />
          <span data-testid="oracle-feed-label" className="sluice-eyebrow">
            Testnet Oracle Feed: USDC/USD (Reflector + Chainlink)
          </span>
        </div>

        <div className="flex items-center gap-2">
          {oracleConfig.weekendMode && (
            <span
              className="tabular-nums rounded-full px-2.5 py-1 text-[11px] font-medium"
              style={{
                backgroundColor: "var(--status-auction-bg)",
                color: "var(--accent-text)",
                border: "1px solid var(--status-auction-border)",
              }}
            >
              Weekend Haircut -{oracleConfig.weekendHaircutBps} bps
            </span>
          )}
          <StatusBadge
            variant={oracleHealth === "Healthy" ? "active" : "degraded"}
            label={
              oracleHealth === "Healthy"
                ? "Dual-Oracle Healthy"
                : oracleErrorReason ?? "Oracle Degraded — Quotes Paused"
            }
          />
        </div>
      </div>

      {/* Bordered 4-column KPI strip (collapses 2x2 on mobile) */}
      <div className="grid grid-cols-2 lg:grid-cols-4">
        <div
          className="p-4 sm:p-5"
          style={{
            borderRight: "1px solid var(--line)",
            borderBottom: "1px solid var(--line)",
          }}
        >
          <div className="flex items-center gap-2">
            <TokenIcon asset="reflector" size="xs" />
            <p className="sluice-eyebrow">Reflector SEP-40</p>
          </div>
          <p
            className="tabular-nums mt-2 text-[clamp(1.25rem,2vw,1.625rem)] font-medium leading-[1.1] tracking-[-0.015em]"
            style={{ color: "var(--ink)" }}
          >
            {oraclePrice ? formatUsdFromStroops(oraclePrice.reflectorPrice, 5) : "—"}
          </p>
          <p className="mt-1.5 text-[12px]" style={{ color: "var(--ink-dim)" }}>
            14dp normalized to 7dp
          </p>
        </div>

        <div
          className="p-4 sm:p-5 lg:border-r"
          style={{
            borderColor: "var(--line)",
            borderBottom: "1px solid var(--line)",
          }}
        >
          <div className="flex items-center gap-2">
            <TokenIcon asset="chainlink" size="xs" />
            <p className="sluice-eyebrow">Chainlink Proxy</p>
          </div>
          <p
            className="tabular-nums mt-2 text-[clamp(1.25rem,2vw,1.625rem)] font-medium leading-[1.1] tracking-[-0.015em]"
            style={{ color: "var(--ink)" }}
          >
            {oraclePrice ? formatUsdFromStroops(oraclePrice.chainlinkPrice, 5) : "—"}
          </p>
          <p className="mt-1.5 text-[12px]" style={{ color: "var(--ink-dim)" }}>
            18dp normalized to 7dp
          </p>
        </div>

        <div
          className="p-4 sm:p-5"
          style={{
            borderRight: "1px solid var(--line)",
            borderBottom: "1px solid var(--line)",
          }}
        >
          <p className="sluice-eyebrow">Cross-Oracle Spread</p>
          <p
            data-testid="oracle-spread-bps"
            className="tabular-nums mt-2 text-[clamp(1.25rem,2vw,1.625rem)] font-medium leading-[1.1] tracking-[-0.015em]"
            style={{
              color:
                spreadBps !== null && spreadBps > oracleConfig.maxDeviationBps
                  ? "var(--status-degraded)"
                  : "var(--ink)",
            }}
          >
            {spreadBps !== null ? `${spreadBps} bps` : "—"}
          </p>
          <p className="tabular-nums mt-1.5 text-[12px]" style={{ color: "var(--ink-dim)" }}>
            Guard limit: &le; {oracleConfig.maxDeviationBps} bps
          </p>
        </div>

        <div
          className="p-4 sm:p-5"
          style={{
            borderBottom: "1px solid var(--line)",
          }}
        >
          <div className="flex items-center gap-2">
            <TokenIcon asset="usdc" size="xs" roundedFull />
            <p className="sluice-eyebrow">Reference &amp; Feed Age</p>
          </div>
          <p
            className="tabular-nums mt-2 text-[clamp(1.25rem,2vw,1.625rem)] font-medium leading-[1.1] tracking-[-0.015em]"
            style={{ color: "var(--ink)" }}
          >
            {oraclePrice ? formatUsdFromStroops(oraclePrice.price, 5) : "—"}
          </p>
          <p className="tabular-nums mt-1.5 text-[12px]" style={{ color: "var(--ink-dim)" }}>
            {feedAgeSecs !== null
              ? `Age ${formatDurationSeconds(feedAgeSecs)} / max ${oracleConfig.maxStaleness.toLocaleString("en-US")}s`
              : `Max staleness ${oracleConfig.maxStaleness.toLocaleString("en-US")}s`}
          </p>
        </div>
      </div>
    </section>
  );
}
