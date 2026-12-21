export function SettlementDiagram() {
  return (
    <div
      className="rounded-[14px] p-5 sm:p-7"
      style={{
        backgroundColor: "var(--surface)",
        border: "1px solid var(--line)",
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
        <div className="flex items-center gap-2.5">
          <span className="sluice-tick" aria-hidden="true" />
          <span className="sluice-eyebrow">Architecture · 1-Tx Atomic Settlement &amp; 2-Layer Clawback Guard</span>
        </div>
        <span className="font-mono text-[11px]" style={{ color: "var(--ink-dim)" }}>
          Soroban Protocol 30 · Zero Intermediary Custody
        </span>
      </div>

      <svg
        viewBox="0 0 880 250"
        className="w-full h-auto block"
        role="img"
        aria-label="Sluice 1-tx atomic direct settlement and two-layer SAC clawback circuit breaker diagram"
      >
        {/* Left Node: Seller */}
        <rect
          x="16"
          y="24"
          width="196"
          height="92"
          rx="10"
          fill="var(--canvas)"
          stroke="var(--line-strong)"
          strokeWidth="1.2"
        />
        <text x="34" y="50" fontSize="10" fill="var(--ink-dim)" letterSpacing="1.6" fontWeight="500">
          RWA HOLDER (SELLER)
        </text>
        <text x="34" y="74" fontSize="15" fill="var(--ink)" fontWeight="500">
          open_exit()
        </text>
        <text x="34" y="96" fontSize="12" fill="var(--ink-secondary)">
          Escrows mockUSDY · 9950→9200 bps
        </text>

        {/* Center Node: Sluice Settlement */}
        <rect
          x="306"
          y="16"
          width="268"
          height="110"
          rx="12"
          fill="var(--canvas)"
          stroke="var(--accent)"
          strokeWidth="1.8"
        />
        <text x="326" y="42" fontSize="10" fill="var(--accent-text)" letterSpacing="1.6" fontWeight="600">
          SLUICE-SETTLEMENT CONTRACT
        </text>
        <text x="326" y="66" fontSize="15" fill="var(--ink)" fontWeight="500">
          1-Tx Atomic fill_exit()
        </text>
        <text x="326" y="88" fontSize="12" fill="var(--ink-secondary)">
          Pulls max_quote_amount · Refunds surplus
        </text>
        <text x="326" y="108" fontSize="11" fill="var(--ink-dim)" className="font-mono">
          Layer 1: inline actual &gt;= recorded
        </text>

        {/* Right Node: Taker / LP */}
        <rect
          x="668"
          y="24"
          width="196"
          height="92"
          rx="10"
          fill="var(--canvas)"
          stroke="var(--line-strong)"
          strokeWidth="1.2"
        />
        <text x="686" y="50" fontSize="10" fill="var(--ink-dim)" letterSpacing="1.6" fontWeight="500">
          LIQUIDITY TAKER (LP)
        </text>
        <text x="686" y="74" fontSize="15" fill="var(--ink)" fontWeight="500">
          Direct USDC ↔ RWA
        </text>
        <text x="686" y="96" fontSize="12" fill="var(--ink-secondary)">
          Receives mockUSDY · Zero AMM impact
        </text>

        {/* Arrows Top Row */}
        <line x1="212" y1="54" x2="300" y2="54" stroke="var(--ink)" strokeWidth="1.5" />
        <polygon points="304,54 296,49 296,59" fill="var(--ink)" />
        <text x="258" y="46" textAnchor="middle" fontSize="10" fill="var(--ink-secondary)" className="font-mono">
          mockUSDY
        </text>

        <line x1="306" y1="88" x2="218" y2="88" stroke="var(--status-active)" strokeWidth="1.5" />
        <polygon points="214,88 222,83 222,93" fill="var(--status-active)" />
        <text x="258" y="104" textAnchor="middle" fontSize="10" fill="var(--status-active)" className="font-mono">
          exact USDC
        </text>

        <line x1="668" y1="54" x2="580" y2="54" stroke="var(--status-active)" strokeWidth="1.5" />
        <polygon points="576,54 584,49 584,59" fill="var(--status-active)" />
        <text x="622" y="46" textAnchor="middle" fontSize="10" fill="var(--status-active)" className="font-mono">
          max USDC
        </text>

        <line x1="574" y1="88" x2="662" y2="88" stroke="var(--accent)" strokeWidth="1.5" />
        <polygon points="666,88 658,83 658,93" fill="var(--accent)" />
        <text x="622" y="104" textAnchor="middle" fontSize="10" fill="var(--accent-text)" className="font-mono">
          RWA + refund
        </text>

        {/* Bottom Left: Dual Oracle */}
        <rect
          x="16"
          y="158"
          width="396"
          height="76"
          rx="10"
          fill="var(--surface-subtle)"
          stroke="var(--line)"
          strokeWidth="1.2"
        />
        <text x="34" y="182" fontSize="10" fill="var(--ink-dim)" letterSpacing="1.6" fontWeight="500">
          DUAL-ORACLE PRICE ADAPTER
        </text>
        <text x="34" y="204" fontSize="14" fill="var(--ink)" fontWeight="500">
          Reflector SEP-40 (14dp) + Chainlink Proxy (18dp) → 7dp
        </text>
        <text x="34" y="222" fontSize="11.5" fill="var(--ink-secondary)">
          Halts quotes if staleness &gt; 90,000s or cross-oracle spread &gt; 150 bps
        </text>

        {/* Bottom Right: Layer 2 Circuit Breaker */}
        <rect
          x="468"
          y="158"
          width="396"
          height="76"
          rx="10"
          fill="var(--status-frozen-bg)"
          stroke="var(--status-frozen-border)"
          strokeWidth="1.2"
        />
        <text x="486" y="182" fontSize="10" fill="var(--status-frozen)" letterSpacing="1.6" fontWeight="600">
          LAYER 2 · SAC CLAWBACK CIRCUIT BREAKER
        </text>
        <text x="486" y="204" fontSize="14" fill="var(--ink)" fontWeight="500">
          Permissionless reconcile_and_trip() &amp; Solvency Gate
        </text>
        <text x="486" y="222" fontSize="11.5" fill="var(--ink-secondary)">
          Freezes on L1 issuer clawback deficit; resume blocked until actual &gt;= recorded
        </text>

        {/* Vertical connector lines */}
        <line x1="360" y1="126" x2="360" y2="158" stroke="var(--line-strong)" strokeDasharray="3 3" strokeWidth="1.2" />
        <line x1="520" y1="126" x2="520" y2="158" stroke="var(--status-frozen)" strokeDasharray="3 3" strokeWidth="1.2" />
      </svg>
    </div>
  );
}
