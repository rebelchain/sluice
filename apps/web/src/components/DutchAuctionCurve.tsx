interface DutchAuctionCurveProps {
  startBps: number;
  floorBps: number;
  currentBps: number;
  progressPct: number;
  durationSecs: number;
}

export function DutchAuctionCurve({
  startBps,
  floorBps,
  currentBps,
  progressPct,
}: DutchAuctionCurveProps) {
  const width = 420;
  const height = 112;
  const padLeft = 44;
  const padRight = 18;
  const padTop = 14;
  const padBottom = 24;

  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const x0 = padLeft;
  const y0 = padTop;
  const xEnd = padLeft + plotW;
  const yFloor = padTop + plotH;

  const clampedPct = Math.min(100, Math.max(0, progressPct));
  const curX = x0 + (plotW * clampedPct) / 100;
  const bpsSpan = Math.max(1, startBps - floorBps);
  const ratio = Math.min(1, Math.max(0, (startBps - currentBps) / bpsSpan));
  const curY = y0 + plotH * ratio;

  return (
    <div
      className="rounded-[10px] p-3"
      style={{
        backgroundColor: "var(--canvas)",
        border: "1px solid var(--line)",
      }}
    >
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto block"
        role="img"
        aria-label={`Linear Dutch Auction decay from ${startBps} bps to ${floorBps} bps, currently at ${currentBps} bps`}
      >
        {/* Horizontal hairlines for start & floor */}
        <line
          x1={x0}
          y1={y0}
          x2={xEnd}
          y2={y0}
          stroke="var(--line)"
          strokeDasharray="3 3"
          strokeWidth="1"
        />
        <line
          x1={x0}
          y1={yFloor}
          x2={xEnd}
          y2={yFloor}
          stroke="var(--line-strong)"
          strokeDasharray="3 3"
          strokeWidth="1"
        />

        {/* Full linear decay path */}
        <line
          x1={x0}
          y1={y0}
          x2={xEnd}
          y2={yFloor}
          stroke="var(--line-strong)"
          strokeWidth="1.5"
        />

        {/* Elapsed terracotta segment */}
        <line
          x1={x0}
          y1={y0}
          x2={curX}
          y2={curY}
          stroke="var(--accent)"
          strokeWidth="2.5"
        />

        {/* Vertical drop guide at current time */}
        <line
          x1={curX}
          y1={curY}
          x2={curX}
          y2={yFloor}
          stroke="var(--accent)"
          strokeOpacity="0.45"
          strokeDasharray="2 2"
          strokeWidth="1"
        />

        {/* Current price marker */}
        <circle
          cx={curX}
          cy={curY}
          r="4.5"
          fill="var(--accent)"
          stroke="var(--surface)"
          strokeWidth="2"
        />

        {/* Axis labels */}
        <text
          x={x0 - 6}
          y={y0 + 3}
          textAnchor="end"
          fontSize="10"
          fill="var(--ink-dim)"
          className="tabular-nums font-mono"
        >
          {startBps}
        </text>
        <text
          x={x0 - 6}
          y={yFloor + 3}
          textAnchor="end"
          fontSize="10"
          fill="var(--ink-dim)"
          className="tabular-nums font-mono"
        >
          {floorBps}
        </text>
        <text
          x={x0}
          y={height - 6}
          textAnchor="start"
          fontSize="10"
          fill="var(--ink-dim)"
          className="tabular-nums font-mono"
        >
          t = 0
        </text>
        <text
          x={xEnd}
          y={height - 6}
          textAnchor="end"
          fontSize="10"
          fill="var(--ink-dim)"
          className="tabular-nums font-mono"
        >
          Floor Clamp (9200 bps)
        </text>
      </svg>
    </div>
  );
}
