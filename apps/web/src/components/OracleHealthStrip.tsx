import { formatDurationSeconds, formatUsdFromStroops } from "@/lib/format";
import type { OracleConfigSnapshot, OracleHealthLabel, OraclePriceSnapshot } from "@/lib/stellar";
import { formatGap } from "./gap";
import { Details, muted } from "./PageParts";
import { StatusBadge } from "./StatusBadge";
import { TokenIcon } from "./TokenIcon";

interface OracleHealthStripProps {
  oracleHealth: OracleHealthLabel;
  oracleErrorReason: string | null;
  oraclePrice: OraclePriceSnapshot | null;
  oracleConfig: OracleConfigSnapshot;
  nowSecs: number;
  simulated: boolean;
  waiting?: boolean;
}

export function OracleHealthStrip({
  oracleHealth,
  oracleErrorReason,
  oraclePrice,
  oracleConfig,
  nowSecs,
  simulated,
  waiting = false,
}: OracleHealthStripProps) {
  const healthy = oracleHealth === "Healthy";
  const usd = (raw: string | undefined) => (waiting ? "…" : raw ? formatUsdFromStroops(raw, 5) : "—");
  const gap = oraclePrice?.deviationBps ?? null;

  return (
    <section
      data-testid="oracle-health-strip"
      data-demo={simulated ? "simulated" : undefined}
      aria-label="Price sources"
      className="sl-card h-full"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="t-h3">Two price sources</h2>
        {waiting ? (
          <span className="text-[14px]" style={muted}>Reading…</span>
        ) : (
          <StatusBadge variant={healthy ? "active" : "degraded"} label={healthy ? "In agreement" : "Quotes paused"} />
        )}
      </div>
      {!healthy && (
        <p className="mt-2 text-[15px] [overflow-wrap:anywhere]" style={{ color: "var(--status-degraded)" }}>
          {oracleErrorReason ?? "Oracle Degraded — Quotes Paused"}
        </p>
      )}
      <p className="mt-2" style={muted}>
        <span data-testid="oracle-feed-label">Testnet feed: USDC/USD.</span>{" "}
        {waiting
          ? "Quotes stop if the two drift too far apart."
          : `Quotes stop if they drift more than ${oracleConfig.maxDeviationBps / 100}% apart.`}
      </p>
      {oracleConfig.weekendMode && (
        <p className="tabular-nums mt-2 text-[15px] font-medium" style={{ color: "var(--accent-text)" }}>
          Weekend haircut is on: −{(oracleConfig.weekendHaircutBps / 100).toFixed(2)}%.
        </p>
      )}

      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        {(
          [
            ["reflector", "Reflector", oraclePrice?.reflectorPrice],
            ["chainlink", "Chainlink", oraclePrice?.chainlinkPrice],
          ] as const
        ).map(([asset, name, raw]) => (
          <div key={asset} className="sl-inner flex items-center justify-between gap-3">
            <span className="flex items-center gap-2.5">
              <TokenIcon asset={asset} size="md" />
              {name}
            </span>
            <strong className="tabular-nums text-[20px] font-semibold">{usd(raw)}</strong>
          </div>
        ))}
      </div>

      <Details>
        <p className="tabular-nums">
          Price used: {usd(oraclePrice?.price)}. Gap:{" "}
          <span
            data-testid="oracle-spread-bps"
            style={{ color: gap !== null && gap > oracleConfig.maxDeviationBps ? "var(--status-degraded)" : undefined }}
          >
            {gap !== null ? formatGap(gap) : "—"}
          </span>
          {waiting ? "." : `, limit ${oracleConfig.maxDeviationBps} bps.`}
        </p>
        <p className="tabular-nums">
          Age: {oraclePrice ? formatDurationSeconds(Math.max(0, nowSecs - oraclePrice.timestamp)) : "—"}
          {waiting ? "." : `, limit ${formatDurationSeconds(oracleConfig.maxStaleness)}.`}
        </p>
        <p>Reflector SEP-40 (14 decimals) and Chainlink Proxy (18 decimals), both normalized to 7.</p>
        {oracleConfig.weekendMode && <p>Weekend haircut: {oracleConfig.weekendHaircutBps} bps.</p>}
      </Details>
    </section>
  );
}
