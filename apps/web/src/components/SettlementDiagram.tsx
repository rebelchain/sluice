import { TokenIcon } from "./TokenIcon";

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
          <span className="sluice-eyebrow">
            Settlement Flow · 1-Tx Direct Swap &amp; 2-Layer Clawback Lock
          </span>
        </div>
        <span className="font-mono text-[11px]" style={{ color: "var(--ink-dim)" }}>
          Soroban Protocol 30 · $0 Parked USDC
        </span>
      </div>

      {/* Desktop & Tablet SVG Architecture Diagram */}
      <svg
        viewBox="0 0 960 264"
        className="hidden sm:block w-full h-auto"
        role="img"
        aria-label="Sluice 1-tx atomic direct settlement and two-layer SAC clawback circuit breaker diagram"
      >
        {/* Left Node: Seller */}
        <rect
          x="12"
          y="24"
          width="236"
          height="96"
          rx="10"
          fill="var(--canvas)"
          stroke="var(--line-strong)"
          strokeWidth="1.2"
        />
        <image href="/tokens/usdy.png" x="28" y="36" width="20" height="20" />
        <text x="54" y="50" fontSize="10" fill="var(--ink-dim)" letterSpacing="1.4" fontWeight="500">
          EXIT SELLER (RWA)
        </text>
        <text x="28" y="76" fontSize="15" fill="var(--ink)" fontWeight="500">
          open_exit()
        </text>
        <text x="28" y="98" fontSize="11.5" fill="var(--ink-secondary)">
          Escrows USDY · 0.5%→8.0% disc.
        </text>

        {/* Center Node: Sluice Settlement */}
        <rect
          x="332"
          y="16"
          width="296"
          height="112"
          rx="12"
          fill="var(--canvas)"
          stroke="var(--accent)"
          strokeWidth="1.8"
        />
        <image href="/brand/sluice-mark.svg" x="350" y="28" width="20" height="20" />
        <text x="376" y="42" fontSize="10" fill="var(--accent-text)" letterSpacing="1.4" fontWeight="600">
          SLUICE-SETTLEMENT
        </text>
        <text x="350" y="68" fontSize="15" fill="var(--ink)" fontWeight="500">
          1-Tx Atomic fill_exit()
        </text>
        <text x="350" y="90" fontSize="11.5" fill="var(--ink-secondary)">
          Pulls max_quote · Refunds surplus
        </text>
        <text x="350" y="110" fontSize="11" fill="var(--ink-dim)" className="font-mono">
          Layer 1: Vault Balance &gt;= Owed
        </text>

        {/* Right Node: Taker / LP */}
        <rect
          x="712"
          y="24"
          width="236"
          height="96"
          rx="10"
          fill="var(--canvas)"
          stroke="var(--line-strong)"
          strokeWidth="1.2"
        />
        <image href="/tokens/usdc.svg" x="728" y="36" width="20" height="20" />
        <text x="754" y="50" fontSize="10" fill="var(--ink-dim)" letterSpacing="1.4" fontWeight="500">
          INSTANT BUYER (LP)
        </text>
        <text x="728" y="76" fontSize="15" fill="var(--ink)" fontWeight="500">
          Direct USDC ↔ RWA
        </text>
        <text x="728" y="98" fontSize="11.5" fill="var(--ink-secondary)">
          $0 parked USDC · Zero AMM impact
        </text>

        {/* Arrows Top Row */}
        <line x1="248" y1="54" x2="326" y2="54" stroke="var(--ink)" strokeWidth="1.5" />
        <polygon points="330,54 322,49 322,59" fill="var(--ink)" />
        <text x="290" y="46" textAnchor="middle" fontSize="10" fill="var(--ink-secondary)" className="font-mono">
          mockUSDY
        </text>

        <line x1="332" y1="90" x2="254" y2="90" stroke="var(--status-active)" strokeWidth="1.5" />
        <polygon points="250,90 258,85 258,95" fill="var(--status-active)" />
        <text x="290" y="106" textAnchor="middle" fontSize="10" fill="var(--status-active)" className="font-mono">
          exact USDC
        </text>

        <line x1="712" y1="54" x2="634" y2="54" stroke="var(--status-active)" strokeWidth="1.5" />
        <polygon points="630,54 638,49 638,59" fill="var(--status-active)" />
        <text x="670" y="46" textAnchor="middle" fontSize="10" fill="var(--status-active)" className="font-mono">
          max USDC
        </text>

        <line x1="628" y1="90" x2="706" y2="90" stroke="var(--accent)" strokeWidth="1.5" />
        <polygon points="710,90 702,85 702,95" fill="var(--accent)" />
        <text x="670" y="106" textAnchor="middle" fontSize="10" fill="var(--accent-text)" className="font-mono">
          RWA + refund
        </text>

        {/* Bottom Left: Dual Oracle */}
        <rect
          x="12"
          y="166"
          width="448"
          height="82"
          rx="10"
          fill="var(--surface-subtle)"
          stroke="var(--line)"
          strokeWidth="1.2"
        />
        <image href="/protocols/reflector.png" x="28" y="176" width="18" height="18" />
        <image href="/protocols/chainlink.svg" x="50" y="176" width="18" height="18" />
        <text x="76" y="190" fontSize="10" fill="var(--ink-dim)" letterSpacing="1.4" fontWeight="500">
          DUAL-ORACLE PRICE ADAPTER
        </text>
        <text x="28" y="214" fontSize="14" fill="var(--ink)" fontWeight="500">
          Reflector SEP-40 (14dp) + Chainlink Proxy (18dp) → 7dp
        </text>
        <text x="28" y="234" fontSize="11.5" fill="var(--ink-secondary)">
          Halts quotes if staleness &gt; 90,000s or cross-oracle spread &gt; 150 bps
        </text>

        {/* Bottom Right: Layer 2 Circuit Breaker */}
        <rect
          x="500"
          y="166"
          width="448"
          height="82"
          rx="10"
          fill="var(--status-frozen-bg)"
          stroke="var(--status-frozen-border)"
          strokeWidth="1.2"
        />
        <text x="516" y="190" fontSize="10" fill="var(--status-frozen)" letterSpacing="1.4" fontWeight="600">
          LAYER 2 · SAC CLAWBACK CIRCUIT BREAKER
        </text>
        <text x="516" y="214" fontSize="14" fill="var(--ink)" fontWeight="500">
          Permissionless reconcile_and_trip() &amp; Solvency Gate
        </text>
        <text x="516" y="234" fontSize="11.5" fill="var(--ink-secondary)">
          Freezes on L1 clawback; reopens only at 100% vault balance
        </text>

        {/* Vertical connector lines */}
        <line x1="396" y1="128" x2="396" y2="166" stroke="var(--line-strong)" strokeDasharray="3 3" strokeWidth="1.2" />
        <line x1="564" y1="128" x2="564" y2="166" stroke="var(--status-frozen)" strokeDasharray="3 3" strokeWidth="1.2" />
      </svg>

      {/* Mobile Stacked Architectural Flow (390px legible fallback) */}
      <div className="sm:hidden space-y-3">
        <div
          className="rounded-[10px] p-3.5"
          style={{
            backgroundColor: "var(--canvas)",
            border: "1px solid var(--line-strong)",
          }}
        >
          <div className="flex items-center gap-2">
            <TokenIcon asset="usdy" size="xs" roundedFull />
            <p className="sluice-eyebrow">Exit Seller (RWA)</p>
          </div>
          <p className="mt-1 text-[14px] font-medium" style={{ color: "var(--ink)" }}>
            open_exit()
          </p>
          <p className="tabular-nums mt-0.5 text-[12px]" style={{ color: "var(--ink-secondary)" }}>
            Escrows mockUSDY · 0.5%→8.0% discount · Receives exact USDC
          </p>
        </div>

        <div
          className="rounded-[10px] p-3.5"
          style={{
            backgroundColor: "var(--canvas)",
            border: "1.5px solid var(--accent)",
          }}
        >
          <div className="flex items-center gap-2">
            <TokenIcon asset="sluice" size="xs" />
            <p className="sluice-eyebrow" style={{ color: "var(--accent-text)" }}>
              Sluice-Settlement
            </p>
          </div>
          <p className="mt-1 text-[14px] font-medium" style={{ color: "var(--ink)" }}>
            1-Tx Atomic fill_exit()
          </p>
          <p className="mt-0.5 text-[12px]" style={{ color: "var(--ink-secondary)" }}>
            Pulls max_quote_amount, forwards exact USDC, refunds surplus
          </p>
          <p className="mt-1 font-mono text-[11px]" style={{ color: "var(--ink-dim)" }}>
            Layer 1: Actual Vault Balance &gt;= Owed to Sellers
          </p>
        </div>

        <div
          className="rounded-[10px] p-3.5"
          style={{
            backgroundColor: "var(--canvas)",
            border: "1px solid var(--line-strong)",
          }}
        >
          <div className="flex items-center gap-2">
            <TokenIcon asset="usdc" size="xs" roundedFull />
            <p className="sluice-eyebrow">Instant Buyer (LP)</p>
          </div>
          <p className="mt-1 text-[14px] font-medium" style={{ color: "var(--ink)" }}>
            Direct USDC ↔ RWA
          </p>
          <p className="mt-0.5 text-[12px]" style={{ color: "var(--ink-secondary)" }}>
            $0 parked USDC · Sends max USDC · Receives mockUSDY + surplus refund
          </p>
        </div>

        <div
          className="rounded-[10px] p-3.5"
          style={{
            backgroundColor: "var(--surface-subtle)",
            border: "1px solid var(--line)",
          }}
        >
          <div className="flex items-center gap-1.5">
            <TokenIcon asset="reflector" size="xs" />
            <TokenIcon asset="chainlink" size="xs" />
            <p className="sluice-eyebrow">Dual-Oracle Price Adapter</p>
          </div>
          <p className="mt-1 text-[13px] font-medium" style={{ color: "var(--ink)" }}>
            Reflector (14dp) + Chainlink (18dp) → 7dp
          </p>
          <p className="tabular-nums mt-0.5 text-[12px]" style={{ color: "var(--ink-secondary)" }}>
            Halts if staleness &gt; 90,000s or spread &gt; 150 bps
          </p>
        </div>

        <div
          className="rounded-[10px] p-3.5"
          style={{
            backgroundColor: "var(--status-frozen-bg)",
            border: "1px solid var(--status-frozen-border)",
          }}
        >
          <p className="sluice-eyebrow" style={{ color: "var(--status-frozen)" }}>
            Layer 2 · SAC Clawback Circuit Breaker
          </p>
          <p className="mt-1 text-[13px] font-medium" style={{ color: "var(--ink)" }}>
            Permissionless reconcile_and_trip() &amp; Solvency Gate
          </p>
          <p className="mt-0.5 text-[12px]" style={{ color: "var(--ink-secondary)" }}>
            Freezes on L1 clawback; reopens only at 100% vault balance
          </p>
        </div>
      </div>
    </div>
  );
}
