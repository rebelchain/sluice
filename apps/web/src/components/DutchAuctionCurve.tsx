interface DutchAuctionCurveProps {
  startBps: number;
  floorBps: number;
  currentBps: number;
  progressPct: number;
}

/** A price in basis points of the reference, said as the discount it is. */
export const discountOff = (bps: number) => `${((10_000 - bps) / 100).toFixed(2)}%`;

export function DutchAuctionCurve({ startBps, floorBps, currentBps, progressPct }: DutchAuctionCurveProps) {
  const x = 8 + (584 * Math.min(100, Math.max(0, progressPct))) / 100;
  const fallen = Math.min(1, Math.max(0, (startBps - currentBps) / Math.max(1, startBps - floorBps)));
  const y = 12 + 96 * fallen;

  return (
    <div>
      <svg
        viewBox="0 0 600 124"
        className="block h-auto w-full"
        role="img"
        aria-label={`The discount grows from ${discountOff(startBps)} to ${discountOff(floorBps)}. It is ${discountOff(currentBps)} now.`}
      >
        <path d="M8 12 L592 108 L592 122 L8 122 Z" fill="var(--accent)" opacity=".1" />
        <path d="M8 12 L592 108" stroke="var(--soft)" strokeWidth="5" strokeLinecap="round" />
        <path d={`M8 12 L${x} ${y}`} stroke="var(--accent)" strokeWidth="5" strokeLinecap="round" />
        <circle cx={Math.min(x, 588)} cy={y} r="10" fill="var(--dark)" stroke="var(--inner)" strokeWidth="4" />
      </svg>
      <p className="tabular-nums mt-1 flex justify-between gap-3 text-[14px]" style={{ color: "var(--ink-secondary)" }}>
        <span>starts at {discountOff(startBps)} off</span>
        <span>stops at {discountOff(floorBps)} off</span>
      </p>
    </div>
  );
}
