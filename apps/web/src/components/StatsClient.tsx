"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Loader2,
  OctagonAlert,
  RefreshCw,
  ShieldAlert,
  Wallet,
} from "lucide-react";
import {
  DEMO_MODE,
  DEMO_TX_NOTICE,
  SIMULATED_LABEL,
  nowSecs as readClockSecs,
} from "@/demo/seed";
import {
  DEPLOYMENT,
  EXPLORER_BASE,
  readExitBoardSnapshot,
  type ExitBoardSnapshot,
} from "@/lib/stellar";
import {
  submitReconcileReserves,
  type TxLifecycleStage,
  type TxSubmissionReceipt,
} from "@/lib/stellar-tx";
import { formatStroops, truncateAddress } from "@/lib/format";
import { useWallet } from "./WalletProvider";
import { StatusBadge } from "./StatusBadge";
import { OracleHealthStrip } from "./OracleHealthStrip";
import { TokenIcon, type AssetKey } from "./TokenIcon";

interface StatsClientProps {
  initialSnapshot: ExitBoardSnapshot;
}

const CONTRACT_REGISTRY: ReadonlyArray<{
  name: string;
  asset: AssetKey;
  role: string;
  id: string;
}> = [
  {
    name: "sluice-settlement",
    asset: "sluice",
    role: "Dutch Auction escrow & 2-layer SAC clawback circuit breaker",
    id: DEPLOYMENT.contracts.sluiceSettlement,
  },
  {
    name: "price-adapter",
    asset: "stellar",
    role: "Dual-oracle normalizer (14dp/18dp → 7dp) + staleness/spread guards",
    id: DEPLOYMENT.contracts.priceAdapter,
  },
  {
    name: "mockUSDY SAC",
    asset: "usdy",
    role: "Revocable & clawback-enabled RWA Stellar Asset Contract",
    id: DEPLOYMENT.contracts.mockUsdySac,
  },
  {
    name: "USDC SAC",
    asset: "usdc",
    role: "Classic Stellar Testnet USDC settlement asset",
    id: DEPLOYMENT.contracts.usdcSac,
  },
  {
    name: "Reflector SEP-40",
    asset: "reflector",
    role: "Primary decentralized Stellar oracle feed (14 decimals)",
    id: DEPLOYMENT.contracts.reflectorOracle,
  },
  {
    name: "Chainlink Proxy",
    asset: "chainlink",
    role: "Cross-validation reference oracle feed (18 decimals)",
    id: DEPLOYMENT.contracts.chainlinkProxy,
  },
];

const RECONCILE_STAGE_LABELS: Record<TxLifecycleStage, string> = {
  idle: "",
  simulating: "Simulating reconcile_and_trip()…",
  awaiting_signature: "Awaiting wallet signature…",
  submitting: "Submitting to Stellar Testnet…",
  confirmed: "Reconciliation confirmed on-chain",
  error: "Reconciliation failed",
};

export function StatsClient({ initialSnapshot }: StatsClientProps) {
  const { address, connect, signTransaction } = useWallet();
  const [snapshot, setSnapshot] = useState<ExitBoardSnapshot>(initialSnapshot);
  const [nowSecs, setNowSecs] = useState<number>(initialSnapshot.fetchedAt);
  const [refreshing, setRefreshing] = useState(false);

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [reconcileStage, setReconcileStage] = useState<TxLifecycleStage>("idle");
  const [reconcileError, setReconcileError] = useState<string | null>(null);
  const [reconcileReceipt, setReconcileReceipt] = useState<TxSubmissionReceipt | null>(null);

  useEffect(() => {
    const timer = setInterval(() => {
      setNowSecs(readClockSecs());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const next = await readExitBoardSnapshot(6500);
      setSnapshot(next);
      setNowSecs(next.fetchedAt);
    } finally {
      setRefreshing(false);
    }
  }, []);

  const handleCopy = useCallback(async (id: string) => {
    try {
      await navigator.clipboard.writeText(id);
      setCopiedId(id);
      setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 1800);
    } catch {
      // Clipboard API unavailable in non-HTTPS contexts
    }
  }, []);

  const handleReconcile = useCallback(async () => {
    setReconcileError(null);
    setReconcileReceipt(null);
    if (DEMO_MODE) {
      setReconcileStage("error");
      setReconcileError(DEMO_TX_NOTICE);
      return;
    }

    const activeAddress = address ?? (await connect());
    if (!activeAddress) return;

    try {
      const receipt = await submitReconcileReserves({
        caller: activeAddress,
        signTransaction,
        onStage: setReconcileStage,
      });
      setReconcileReceipt(receipt);
      await handleRefresh();
    } catch (err) {
      setReconcileStage("error");
      setReconcileError(
        err instanceof Error ? err.message : "Failed to submit reconcile_and_trip",
      );
    }
  }, [address, connect, handleRefresh, signTransaction]);

  const isFrozen = snapshot.protocolState.status === "Frozen";
  const isSimulated = snapshot.dataSource === "simulated";
  const actualBig = BigInt(snapshot.protocolState.actualRwaBalance);
  const recordedBig = BigInt(snapshot.protocolState.recordedRwaBalance);
  const liveShortfall = recordedBig > actualBig ? recordedBig - actualBig : 0n;
  const reconcileBusy =
    reconcileStage === "simulating" ||
    reconcileStage === "awaiting_signature" ||
    reconcileStage === "submitting";

  return (
    <div className="sluice-container space-y-6">
      {/* Global Frozen Banner */}
      {isFrozen && (
        <div
          data-testid="banner-protocol-frozen"
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] px-4 py-3.5 sm:px-5"
          style={{
            backgroundColor: "var(--status-frozen-bg)",
            border: "1px solid var(--status-frozen-border)",
            color: "var(--status-frozen)",
          }}
        >
          <div className="flex items-start gap-3">
            <OctagonAlert className="h-5 w-5 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="text-[14px] font-medium">
                Protocol Frozen — Clawback Deficit Detected
              </p>
              <p className="tabular-nums mt-0.5 text-[13px]">
                Recorded escrow deficit:{" "}
                <strong>{formatStroops(snapshot.protocolState.deficit, 4)} mockUSDY</strong>.
                Solvency-gated <code className="font-mono">resume_after_reconciliation</code>{" "}
                remains locked until reserves match recorded liabilities.
              </p>
            </div>
          </div>
          <Link
            href="/judge"
            className="sluice-btn inline-flex min-h-[44px] sm:min-h-[38px] items-center rounded-full px-4 text-[12px] font-medium"
            style={{
              backgroundColor: "var(--action-bg)",
              color: "var(--action-ink)",
            }}
          >
            Recover in Judge Tour
          </Link>
        </div>
      )}

      {/* RPC Fallback Banner */}
      {isSimulated && (
        <div
          data-testid="banner-rpc-fallback"
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] px-4 py-3 sm:px-5"
          style={{
            backgroundColor: "var(--status-degraded-bg)",
            border: "1px solid var(--status-degraded-border)",
            color: "var(--status-degraded)",
          }}
        >
          <div className="flex items-center gap-2.5 text-[13px]">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              <strong>{SIMULATED_LABEL}</strong> — Displaying deterministic Testnet seed (
              {snapshot.fallbackReason ?? "Soroban RPC temporarily unreachable"}).
            </span>
          </div>
          <button
            type="button"
            onClick={() => void handleRefresh()}
            hidden={DEMO_MODE}
            disabled={refreshing}
            className="sluice-btn inline-flex min-h-[44px] sm:min-h-[36px] items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12px] font-medium cursor-pointer disabled:opacity-60"
            style={{
              backgroundColor: "var(--action-bg)",
              color: "var(--action-ink)",
            }}
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            <span>{refreshing ? "Retrying…" : "Retry Live RPC"}</span>
          </button>
        </div>
      )}

      {/* Page Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 pt-2">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="sluice-tick" aria-hidden="true" />
            <span className="sluice-eyebrow">Proof of Reserves · Protocol Telemetry</span>
          </div>
          <h1 className="mt-2.5 text-[clamp(1.75rem,3vw,2.5rem)] leading-[1.08] tracking-[-0.025em]">
            <span className="font-light" style={{ color: "var(--ink-dim)" }}>
              Escrow solvency &amp;{" "}
            </span>
            <span className="font-medium" style={{ color: "var(--ink)" }}>
              clawback circuit breaker.
            </span>
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <StatusBadge
            testId="stats-protocol-status"
            simulated={isSimulated}
            variant={isFrozen ? "frozen" : "active"}
            label={isFrozen ? "Protocol Frozen" : "Active — Reserves Verified"}
          />
          <button
            type="button"
            onClick={() => void handleRefresh()}
            hidden={DEMO_MODE}
            disabled={refreshing}
            className="sluice-btn inline-flex min-h-[44px] sm:min-h-[38px] items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12px] font-medium cursor-pointer disabled:opacity-60"
            style={{
              backgroundColor: "var(--surface)",
              color: "var(--ink)",
              border: "1px solid var(--line-strong)",
            }}
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            <span>{refreshing ? "Syncing…" : "Refresh On-Chain"}</span>
          </button>
        </div>
      </div>

      {/* Bordered 4-Column Proof of Reserves Strip */}
      <section
        data-testid="stats-por-strip"
        data-demo={isSimulated ? "simulated" : undefined}
        aria-label="Proof of Reserves"
        className="rounded-[12px] overflow-hidden"
        style={{
          backgroundColor: "var(--surface)",
          border: "1px solid var(--line)",
        }}
      >
        <div
          className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5"
          style={{ borderBottom: "1px solid var(--line)" }}
        >
          <div className="flex items-center gap-2.5">
            <span className="sluice-tick" aria-hidden="true" />
            <span className="sluice-eyebrow">
              Vault Solvency Invariant: Actual Vault Balance &gt;= Owed to Sellers
            </span>
          </div>

          <button
            type="button"
            data-testid="stats-reconcile-btn"
            onClick={() => void handleReconcile()}
            disabled={reconcileBusy}
            className="sluice-btn inline-flex min-h-[44px] sm:min-h-[38px] items-center gap-2 rounded-full px-4 py-1.5 text-[12px] font-medium cursor-pointer disabled:opacity-65"
            style={{
              backgroundColor: "var(--action-bg)",
              color: "var(--action-ink)",
            }}
          >
            {reconcileBusy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : address ? (
              <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>
              {reconcileBusy
                ? RECONCILE_STAGE_LABELS[reconcileStage]
                : address
                  ? "Reconcile Reserves"
                  : "Connect Wallet to Reconcile Reserves"}
            </span>
          </button>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4">
          <div
            className="p-4 sm:p-5"
            style={{
              borderRight: "1px solid var(--line)",
              borderBottom: "1px solid var(--line)",
            }}
          >
            <div className="flex items-center gap-1.5">
              <TokenIcon asset="usdy" size="xs" roundedFull />
              <p className="sluice-eyebrow">Actual Vault Balance</p>
            </div>
            <p
              className="tabular-nums mt-2 text-[clamp(1.25rem,2vw,1.625rem)] font-medium leading-[1.1]"
              style={{ color: "var(--ink)" }}
            >
              {formatStroops(snapshot.protocolState.actualRwaBalance, 4)}
            </p>
            <p className="mt-1.5 text-[12px]" style={{ color: "var(--ink-dim)" }}>
              mockUSDY in vault (<code className="font-mono text-[11px]">actual_rwa_balance</code>)
            </p>
          </div>

          <div
            className="p-4 sm:p-5 lg:border-r"
            style={{
              borderColor: "var(--line)",
              borderBottom: "1px solid var(--line)",
            }}
          >
            <div className="flex items-center gap-1.5">
              <TokenIcon asset="usdy" size="xs" roundedFull />
              <p className="sluice-eyebrow">Owed to Sellers</p>
            </div>
            <p
              className="tabular-nums mt-2 text-[clamp(1.25rem,2vw,1.625rem)] font-medium leading-[1.1]"
              style={{ color: "var(--ink)" }}
            >
              {formatStroops(snapshot.protocolState.recordedRwaBalance, 4)}
            </p>
            <p className="mt-1.5 text-[12px]" style={{ color: "var(--ink-dim)" }}>
              mockUSDY owed (<code className="font-mono text-[11px]">recorded_rwa_balance</code>)
            </p>
          </div>

          <div
            className="p-4 sm:p-5"
            style={{
              borderRight: "1px solid var(--line)",
              borderBottom: "1px solid var(--line)",
            }}
          >
            <p className="sluice-eyebrow">Live Deficit</p>
            <p
              className="tabular-nums mt-2 text-[clamp(1.25rem,2vw,1.625rem)] font-medium leading-[1.1]"
              style={{
                color:
                  BigInt(snapshot.protocolState.deficit) > 0n || liveShortfall > 0n
                    ? "var(--status-frozen)"
                    : "var(--status-active)",
              }}
            >
              {formatStroops(
                liveShortfall > 0n ? liveShortfall : snapshot.protocolState.deficit,
                4,
              )}
            </p>
            <p className="mt-1.5 text-[12px]" style={{ color: "var(--ink-dim)" }}>
              mockUSDY clawback shortfall
            </p>
          </div>

          <div
            className="p-4 sm:p-5"
            style={{
              borderBottom: "1px solid var(--line)",
            }}
          >
            <p className="sluice-eyebrow">Circuit Breaker</p>
            <p
              className="mt-2 text-[clamp(1.25rem,2vw,1.625rem)] font-medium leading-[1.1]"
              style={{
                color: isFrozen ? "var(--status-frozen)" : "var(--status-active)",
              }}
            >
              {snapshot.protocolState.status}
            </p>
            <p className="tabular-nums mt-1.5 text-[12px]" style={{ color: "var(--ink-dim)" }}>
              Total orders: {snapshot.protocolState.orderCount} ·{" "}
              {snapshot.protocolState.allowlistEnabled ? "Allowlist ON" : "Open LPs"}
            </p>
          </div>
        </div>

        {/* Permissionless Reconcile Helper / Status Row */}
        <div
          className="px-4 py-3 sm:px-5 text-[13px] flex flex-wrap items-center justify-between gap-2"
          style={{
            backgroundColor: "var(--canvas)",
            color: "var(--ink-secondary)",
          }}
        >
          <span>
            <code className="font-mono text-[12px]">reconcile_and_trip()</code> is permissionless:
            anyone can call it to compare live SAC holdings against recorded escrow liabilities and
            freeze the contract if an issuer clawback occurred.
          </span>
          {!address && (
            <span className="text-[12px]" style={{ color: "var(--ink-dim)" }}>
              No wallet connected? Connect above or test zero-wallet in{" "}
              <Link href="/judge" className="underline underline-offset-2 font-medium" style={{ color: "var(--ink)" }}>
                /judge
              </Link>
              .
            </span>
          )}
        </div>

        {reconcileStage === "error" && reconcileError && (
          <div
            role="alert"
            className="px-4 py-3 sm:px-5 text-[12px]"
            style={{
              backgroundColor: "var(--status-frozen-bg)",
              color: "var(--status-frozen)",
              borderTop: "1px solid var(--status-frozen-border)",
            }}
          >
            {reconcileError}
          </div>
        )}

        {reconcileReceipt && (
          <div
            className="px-4 py-3 sm:px-5 text-[12px] flex flex-wrap items-center justify-between gap-2"
            style={{
              backgroundColor: "var(--status-active-bg)",
              color: "var(--status-active)",
              borderTop: "1px solid var(--status-active-border)",
            }}
          >
            <span className="inline-flex items-center gap-1.5 font-medium">
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              Reconciliation confirmed on ledger ({truncateAddress(reconcileReceipt.hash, 8, 6)})
            </span>
            <a
              href={reconcileReceipt.explorerUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 underline underline-offset-2 font-medium"
            >
              <span>View on Stellar Expert</span>
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          </div>
        )}
      </section>

      {/* Dual-Oracle Health Strip */}
      <OracleHealthStrip
        oracleHealth={snapshot.oracleHealth}
        oracleErrorReason={snapshot.oracleErrorReason}
        oraclePrice={snapshot.oraclePrice}
        oracleConfig={snapshot.oracleConfig}
        nowSecs={nowSecs}
        simulated={isSimulated}
      />

      {/* Verified Contract Registry Table */}
      <section
        data-testid="stats-contract-table"
        aria-label="Verified Testnet Contract Registry"
        className="rounded-[12px] overflow-hidden"
        style={{
          backgroundColor: "var(--surface)",
          border: "1px solid var(--line)",
        }}
      >
        <div
          className="flex flex-wrap items-center justify-between gap-2 px-4 py-3.5 sm:px-5"
          style={{ borderBottom: "1px solid var(--line)" }}
        >
          <div className="flex items-center gap-2.5">
            <span className="sluice-tick" aria-hidden="true" />
            <span className="sluice-eyebrow">
              Verified Contract Registry · deployments/testnet.json
            </span>
          </div>
          <span className="font-mono text-[11px]" style={{ color: "var(--ink-dim)" }}>
            Deployed {DEPLOYMENT.deployedAt}
          </span>
        </div>

        {/* Mobile stacked contract cards (< md) */}
        <div className="md:hidden divide-y" style={{ borderColor: "var(--line-subtle)" }}>
          {CONTRACT_REGISTRY.map((entry) => {
            const isCopied = copiedId === entry.id;
            return (
              <div
                key={`mobile-${entry.name}`}
                className="p-4 space-y-2.5"
                style={{ borderBottom: "1px solid var(--line-subtle)" }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <TokenIcon asset={entry.asset} size="sm" />
                      <p className="text-[14px] font-medium" style={{ color: "var(--ink)" }}>
                        {entry.name}
                      </p>
                    </div>
                    <p className="mt-1 text-[12.5px] leading-[1.45]" style={{ color: "var(--ink-secondary)" }}>
                      {entry.role}
                    </p>
                  </div>
                </div>
                <p
                  className="font-mono text-[12px] rounded-[6px] px-2.5 py-1.5 inline-block"
                  style={{
                    backgroundColor: "var(--canvas)",
                    color: "var(--ink)",
                    border: "1px solid var(--line)",
                  }}
                >
                  {truncateAddress(entry.id, 10, 10)}
                </p>
                <div className="grid grid-cols-2 gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => void handleCopy(entry.id)}
                    aria-label={`Copy ${entry.name} contract ID`}
                    className="sluice-btn inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full px-3 text-[12px] font-medium cursor-pointer"
                    style={{
                      backgroundColor: "var(--canvas)",
                      color: isCopied ? "var(--status-active)" : "var(--ink)",
                      border: "1px solid var(--line-strong)",
                    }}
                  >
                    {isCopied ? (
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>{isCopied ? "Copied" : "Copy ID"}</span>
                  </button>
                  <a
                    href={`${EXPLORER_BASE}/contract/${entry.id}`}
                    target="_blank"
                    rel="noreferrer"
                    className="sluice-btn inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full px-3 text-[12px] font-medium"
                    style={{
                      backgroundColor: "var(--canvas)",
                      color: "var(--ink-secondary)",
                      border: "1px solid var(--line)",
                    }}
                  >
                    <span>Explorer</span>
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                </div>
              </div>
            );
          })}
        </div>

        {/* Desktop & Tablet table (>= md) */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr
                style={{
                  borderBottom: "1px solid var(--line)",
                  backgroundColor: "var(--canvas)",
                }}
              >
                <th className="sluice-eyebrow px-4 py-3 sm:px-5">Contract</th>
                <th className="sluice-eyebrow px-4 py-3">Role</th>
                <th className="sluice-eyebrow px-4 py-3">Testnet Contract ID</th>
                <th className="sluice-eyebrow px-4 py-3 sm:px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {CONTRACT_REGISTRY.map((entry) => {
                const isCopied = copiedId === entry.id;
                return (
                  <tr
                    key={entry.name}
                    style={{ borderBottom: "1px solid var(--line-subtle)" }}
                  >
                    <td
                      className="px-4 py-3.5 sm:px-5 text-[14px] font-medium whitespace-nowrap"
                      style={{ color: "var(--ink)" }}
                    >
                      <span className="inline-flex items-center gap-2.5">
                        <TokenIcon asset={entry.asset} size="sm" />
                        <span>{entry.name}</span>
                      </span>
                    </td>
                    <td
                      className="px-4 py-3.5 text-[13px] min-w-[220px]"
                      style={{ color: "var(--ink-secondary)" }}
                    >
                      {entry.role}
                    </td>
                    <td
                      className="px-4 py-3.5 font-mono text-[12px] whitespace-nowrap"
                      style={{ color: "var(--ink)" }}
                    >
                      {truncateAddress(entry.id, 8, 8)}
                    </td>
                    <td className="px-4 py-3.5 sm:px-5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleCopy(entry.id)}
                          aria-label={`Copy ${entry.name} contract ID`}
                          className="sluice-btn inline-flex min-h-[34px] items-center gap-1 rounded-full px-3 text-[12px] font-medium cursor-pointer"
                          style={{
                            backgroundColor: "var(--canvas)",
                            color: isCopied ? "var(--status-active)" : "var(--ink)",
                            border: "1px solid var(--line-strong)",
                          }}
                        >
                          {isCopied ? (
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          <span>{isCopied ? "Copied" : "Copy"}</span>
                        </button>

                        <a
                          href={`${EXPLORER_BASE}/contract/${entry.id}`}
                          target="_blank"
                          rel="noreferrer"
                          className="sluice-btn inline-flex min-h-[34px] items-center gap-1 rounded-full px-3 text-[12px] font-medium"
                          style={{
                            backgroundColor: "var(--canvas)",
                            color: "var(--ink-secondary)",
                            border: "1px solid var(--line)",
                          }}
                        >
                          <span>Explorer</span>
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </a>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
