"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  Loader2,
  OctagonAlert,
  RefreshCw,
  ShieldCheck,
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
  computeDutchAuctionQuote,
  readExitBoardSnapshot,
  type ExitBoardSnapshot,
  type ExitOrderSnapshot,
} from "@/lib/stellar";
import {
  submitFillExit,
  submitOpenExit,
  type TxLifecycleStage,
  type TxSubmissionReceipt,
} from "@/lib/stellar-tx";
import { useWallet } from "./WalletProvider";
import {
  formatBpsAsPercent,
  formatDiscountFromPar,
  formatDurationSeconds,
  formatStroops,
  formatUsdFromStroops,
  truncateAddress,
} from "@/lib/format";
import { StatusBadge } from "./StatusBadge";
import { OracleHealthStrip } from "./OracleHealthStrip";
import { DutchAuctionCurve } from "./DutchAuctionCurve";
import { TokenIcon } from "./TokenIcon";

interface ExitBoardClientProps {
  initialSnapshot: ExitBoardSnapshot;
}

const DURATION_PRESETS = [
  { label: "15m", seconds: 900 },
  { label: "1h", seconds: 3600 },
  { label: "4h", seconds: 14400 },
  { label: "12h", seconds: 43200 },
] as const;

const STAGE_LABELS: Record<TxLifecycleStage, string> = {
  idle: "",
  simulating: "Simulating on Soroban Testnet…",
  awaiting_signature: "Awaiting wallet signature…",
  submitting: "Submitting to Stellar Testnet…",
  confirmed: "Confirmed on ledger",
  error: "Transaction failed",
};

export function ExitBoardClient({ initialSnapshot }: ExitBoardClientProps) {
  const { address, connect, signTransaction } = useWallet();
  const [snapshot, setSnapshot] = useState<ExitBoardSnapshot>(initialSnapshot);
  const [nowSecs, setNowSecs] = useState<number>(initialSnapshot.fetchedAt);
  const [refreshing, setRefreshing] = useState(false);

  const [mode, setMode] = useState<"orders" | "open">("orders");
  const [selectedOrderId, setSelectedOrderId] = useState<number | null>(() => {
    const firstOpen = initialSnapshot.orders.find((o) => o.status === "Open");
    return firstOpen?.orderId ?? initialSnapshot.orders[0]?.orderId ?? null;
  });

  // Form state for "Open Exit" tab
  const [previewRwaInput, setPreviewRwaInput] = useState("10.00");
  const [previewDurationSecs, setPreviewDurationSecs] = useState<number>(3600);

  // Live transaction signing state
  const [txAction, setTxAction] = useState<"open" | "fill" | null>(null);
  const [txStage, setTxStage] = useState<TxLifecycleStage>("idle");
  const [txError, setTxError] = useState<string | null>(null);
  const [txReceipt, setTxReceipt] = useState<TxSubmissionReceipt | null>(null);

  // Live 1-second clock for Dutch Auction decay & feed age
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
      if (next.orders.length > 0) {
        setSelectedOrderId((prev) => {
          if (prev !== null && next.orders.some((o) => o.orderId === prev)) {
            return prev;
          }
          const openOrder = next.orders.find((o) => o.status === "Open");
          return openOrder?.orderId ?? next.orders[0].orderId;
        });
      }
    } finally {
      setRefreshing(false);
    }
  }, []);

  const selectedOrder: ExitOrderSnapshot | null = useMemo(() => {
    if (selectedOrderId === null) return snapshot.orders[0] ?? null;
    return (
      snapshot.orders.find((o) => o.orderId === selectedOrderId) ??
      snapshot.orders[0] ??
      null
    );
  }, [snapshot.orders, selectedOrderId]);

  const referenceOraclePrice = snapshot.oraclePrice?.price ?? "10000000";

  const selectedQuote = useMemo(() => {
    if (!selectedOrder) return null;
    return computeDutchAuctionQuote(selectedOrder, referenceOraclePrice, nowSecs);
  }, [selectedOrder, referenceOraclePrice, nowSecs]);

  // Preview order calculation for Open Exit tab
  const previewQuote = useMemo(() => {
    const parsed = Number.parseFloat(previewRwaInput);
    const validAmount = Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
    const stroops = BigInt(Math.round(validAmount * 10_000_000));
    const oracle = BigInt(referenceOraclePrice);
    const startUnit = (oracle * 9950n) / 10_000n;
    const floorUnit = (oracle * 9200n) / 10_000n;
    const startQuote = (stroops * startUnit) / 10_000_000n;
    const floorQuote = (stroops * floorUnit) / 10_000_000n;
    return {
      stroops: stroops.toString(),
      startUnit: startUnit.toString(),
      floorUnit: floorUnit.toString(),
      startQuote: startQuote.toString(),
      floorQuote: floorQuote.toString(),
    };
  }, [previewRwaInput, referenceOraclePrice]);

  const isFrozen = snapshot.protocolState.status === "Frozen";
  const isSimulated = snapshot.dataSource === "simulated";
  const reservesMatch =
    BigInt(snapshot.protocolState.actualRwaBalance) >=
    BigInt(snapshot.protocolState.recordedRwaBalance);
  const txBusy =
    txStage === "simulating" ||
    txStage === "awaiting_signature" ||
    txStage === "submitting";

  const handleOpenExit = useCallback(async () => {
    setTxError(null);
    setTxReceipt(null);
    if (BigInt(previewQuote.stroops) <= 0n) {
      setTxError("Enter a mockUSDY amount greater than 0.");
      setTxStage("error");
      return;
    }

    if (DEMO_MODE) {
      setTxAction("open");
      setTxStage("error");
      setTxError(DEMO_TX_NOTICE);
      return;
    }

    const activeAddress = address ?? (await connect());
    if (!activeAddress) return;

    setTxAction("open");
    try {
      const receipt = await submitOpenExit({
        seller: activeAddress,
        rwaAmountStroops: previewQuote.stroops,
        durationSecs: previewDurationSecs,
        signTransaction,
        onStage: setTxStage,
      });
      setTxReceipt(receipt);
      await handleRefresh();
      setMode("orders");
    } catch (err) {
      setTxStage("error");
      setTxError(err instanceof Error ? err.message : "Failed to submit open_exit");
    }
  }, [address, connect, handleRefresh, previewDurationSecs, previewQuote.stroops, signTransaction]);

  const handleFillExit = useCallback(async () => {
    if (!selectedOrder || !selectedQuote) return;
    setTxError(null);
    setTxReceipt(null);

    if (DEMO_MODE) {
      setTxAction("fill");
      setTxStage("error");
      setTxError(DEMO_TX_NOTICE);
      return;
    }

    const activeAddress = address ?? (await connect());
    if (!activeAddress) return;

    setTxAction("fill");
    try {
      const receipt = await submitFillExit({
        taker: activeAddress,
        orderId: selectedOrder.orderId,
        maxQuoteAmountStroops: selectedQuote.maxQuoteAmount,
        signTransaction,
        onStage: setTxStage,
      });
      setTxReceipt(receipt);
      await handleRefresh();
    } catch (err) {
      setTxStage("error");
      setTxError(err instanceof Error ? err.message : "Failed to submit fill_exit");
    }
  }, [address, connect, handleRefresh, selectedOrder, selectedQuote, signTransaction]);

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
                Escrow deficit of{" "}
                <strong>{formatStroops(snapshot.protocolState.deficit, 4)} mockUSDY</strong>{" "}
                recorded on-chain. New exits and fills are halted until reserves are replenished.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Explicit RPC Fallback Banner */}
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
            onClick={handleRefresh}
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
            <span className="sluice-eyebrow">24/7 Live Exit Board · Soroban Protocol 30</span>
          </div>
          <h1 className="mt-2.5 text-[clamp(1.75rem,3vw,2.5rem)] leading-[1.08] tracking-[-0.025em]">
            <span className="font-light" style={{ color: "var(--ink-dim)" }}>
              24/7 instant RWA exit desk.{" "}
            </span>
            <span className="font-medium" style={{ color: "var(--ink)" }}>
              1-tx atomic Dutch Auction.
            </span>
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <StatusBadge
            testId="app-protocol-status"
            simulated={isSimulated}
            variant={isFrozen ? "frozen" : "active"}
            label={
              isFrozen
                ? "Protocol Frozen"
                : reservesMatch
                  ? "Active — Reserves Verified"
                  : "Reserve Mismatch"
            }
          />
          <button
            type="button"
            onClick={handleRefresh}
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
            <span>
              {refreshing
                ? "Syncing RPC…"
                : isSimulated
                  ? "Retry Live RPC"
                  : "Live Testnet RPC"}
            </span>
          </button>
        </div>
      </div>

      {/* Bordered 4-Column Dual-Oracle Health Strip */}
      <OracleHealthStrip
        oracleHealth={snapshot.oracleHealth}
        oracleErrorReason={snapshot.oracleErrorReason}
        oraclePrice={snapshot.oraclePrice}
        oracleConfig={snapshot.oracleConfig}
        nowSecs={nowSecs}
        simulated={isSimulated}
      />

      {/* Zero-Wallet Sea-Mist Callout for Judges & Visitors */}
      <div
        className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] px-4 py-3 sm:px-5"
        style={{
          backgroundColor: "var(--surface-subtle)",
          border: "1px solid var(--line)",
        }}
      >
        <p className="text-[13px] leading-[1.5]" style={{ color: "var(--ink)" }}>
          <strong>No Testnet mockUSDY in your wallet?</strong> Test the full live 4-step protocol
          flow with zero wallet on{" "}
          <code className="font-mono text-[12px]">/judge</code>.
        </p>
        <Link
          href="/judge"
          className="sluice-btn inline-flex min-h-[44px] sm:min-h-[36px] items-center gap-1.5 rounded-full px-4 py-1.5 text-[12px] font-medium whitespace-nowrap"
          style={{
            backgroundColor: "var(--action-bg)",
            color: "var(--action-ink)",
          }}
        >
          <span>Open Judge Tour</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>

      {/* Interactive 2-Column Stage-and-Preview Split */}
      <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
        {/* Left Column: Mode Switch + Orders List OR Open Exit Preview Form */}
        <section className="w-full lg:w-[430px] shrink-0 space-y-4">
          {/* Segmented Mode Switch */}
          <div
            className="grid grid-cols-2 rounded-[10px] p-1"
            style={{
              backgroundColor: "var(--surface)",
              border: "1px solid var(--line)",
            }}
          >
            <button
              type="button"
              onClick={() => setMode("orders")}
              className="sluice-btn min-h-[40px] rounded-[8px] px-3 text-[13px] font-medium cursor-pointer"
              style={{
                backgroundColor: mode === "orders" ? "var(--action-bg)" : "transparent",
                color: mode === "orders" ? "var(--action-ink)" : "var(--ink-secondary)",
              }}
            >
              Active Orders ({snapshot.orders.length})
            </button>
            <button
              type="button"
              onClick={() => setMode("open")}
              className="sluice-btn min-h-[40px] rounded-[8px] px-3 text-[13px] font-medium cursor-pointer"
              style={{
                backgroundColor: mode === "open" ? "var(--action-bg)" : "transparent",
                color: mode === "open" ? "var(--action-ink)" : "var(--ink-secondary)",
              }}
            >
              Open Exit
            </button>
          </div>

          {mode === "orders" ? (
            <div className="space-y-3">
              {snapshot.orders.length === 0 ? (
                <div
                  className="rounded-[12px] p-6 text-center"
                  style={{
                    backgroundColor: "var(--surface)",
                    border: "1px solid var(--line)",
                  }}
                >
                  <p className="text-[14px] font-medium" style={{ color: "var(--ink)" }}>
                    No exit orders found on-chain.
                  </p>
                  <p className="mt-1 text-[13px]" style={{ color: "var(--ink-secondary)" }}>
                    Switch to Open Exit to preview a new Dutch Auction order.
                  </p>
                </div>
              ) : (
                snapshot.orders.map((order, idx) => {
                  const isSelected = selectedOrder?.orderId === order.orderId;
                  const liveQuote = computeDutchAuctionQuote(
                    order,
                    referenceOraclePrice,
                    nowSecs,
                  );
                  const badgeIndex = String(idx + 1).padStart(2, "0");

                  return (
                    <button
                      key={order.orderId}
                      type="button"
                      data-testid={`app-order-row-${order.orderId}`}
                      data-demo={isSimulated ? "simulated" : undefined}
                      onClick={() => setSelectedOrderId(order.orderId)}
                      className="sluice-btn w-full text-left rounded-[12px] p-4 cursor-pointer block"
                      style={{
                        backgroundColor: "var(--surface)",
                        border: isSelected
                          ? "1px solid var(--accent)"
                          : "1px solid var(--line)",
                        boxShadow: isSelected ? "var(--shadow-deep)" : "none",
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <span
                            className="tabular-nums inline-flex h-6 min-w-[26px] items-center justify-center rounded-[3px] px-1.5 text-[12px] font-semibold"
                            style={{
                              backgroundColor: "var(--accent-text)",
                              color: "var(--accent-ink)",
                            }}
                          >
                            {badgeIndex}
                          </span>
                          <span
                            className="tabular-nums text-[15px] font-medium"
                            style={{ color: "var(--ink)" }}
                          >
                            Order #{order.orderId}
                          </span>
                        </div>
                        <StatusBadge
                          variant={
                            order.status === "Open"
                              ? "auction"
                              : order.status === "Filled"
                                ? "filled"
                                : "cancelled"
                          }
                          label={
                            order.status === "Open"
                              ? liveQuote.atFloor
                                ? `8.00% Floor (${order.floorBps} bps)`
                                : `${((10_000 - liveQuote.discountBps) / 100).toFixed(2)}% Disc. · ${liveQuote.discountBps} bps`
                              : order.status
                          }
                        />
                      </div>

                      <div className="mt-3.5 grid grid-cols-2 gap-3">
                        <div>
                          <p className="sluice-eyebrow">Escrowed RWA</p>
                          <p
                            className="tabular-nums mt-1 inline-flex items-center gap-1.5 text-[16px] font-medium"
                            style={{ color: "var(--ink)" }}
                          >
                            <TokenIcon asset="usdy" size="xs" roundedFull />
                            <span>{formatStroops(order.rwaAmount, 2)}</span>
                            <span className="text-[12px]" style={{ color: "var(--ink-dim)" }}>
                              mockUSDY
                            </span>
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="sluice-eyebrow">Current Quote</p>
                          <p
                            className="tabular-nums mt-1 inline-flex items-center justify-end gap-1.5 text-[16px] font-medium"
                            style={{
                              color:
                                order.status === "Open"
                                  ? "var(--accent-text)"
                                  : "var(--ink-secondary)",
                            }}
                          >
                            <TokenIcon asset="usdc" size="xs" roundedFull />
                            <span>{formatStroops(liveQuote.quoteAmount, 4)}</span>
                            <span className="text-[12px]" style={{ color: "var(--ink-dim)" }}>
                              USDC
                            </span>
                          </p>
                        </div>
                      </div>

                      {/* 2px Terracotta decay progress bar */}
                      <div
                        className="mt-3.5 h-[2px] w-full overflow-hidden rounded-full"
                        style={{ backgroundColor: "var(--line-subtle)" }}
                      >
                        <div
                          className="sluice-progress-fill h-full"
                          style={{
                            width:
                              order.status === "Open"
                                ? `${liveQuote.progressPct}%`
                                : "100%",
                            backgroundColor:
                              order.status === "Open"
                                ? "var(--accent)"
                                : "var(--line-strong)",
                          }}
                        />
                      </div>

                      <div
                        className="mt-2.5 flex items-center justify-between text-[12px]"
                        style={{ color: "var(--ink-dim)" }}
                      >
                        <span className="font-mono">
                          Seller {truncateAddress(order.seller)}
                        </span>
                        <span className="tabular-nums">
                          {order.status === "Open"
                            ? liveQuote.atFloor
                              ? "Floor locked (92.00%)"
                              : `${formatDurationSeconds(liveQuote.remainingSecs)} left`
                            : `Duration ${formatDurationSeconds(order.durationSecs)}`}
                        </span>
                      </div>
                    </button>
                  );
                })
              )}

              {/* Compact Proof-of-Reserves Summary Card */}
              <div
                data-testid="app-reserve-summary"
                data-demo={isSimulated ? "simulated" : undefined}
                className="rounded-[12px] p-4"
                style={{
                  backgroundColor: "var(--surface-subtle)",
                  border: "1px solid var(--line)",
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="sluice-eyebrow">Escrow Reserve Invariant</span>
                  <ShieldCheck
                    className="h-4 w-4"
                    style={{ color: reservesMatch ? "var(--status-active)" : "var(--status-frozen)" }}
                    aria-hidden="true"
                  />
                </div>
                <div className="mt-2.5 grid grid-cols-2 gap-3 text-[13px]">
                  <div>
                    <p style={{ color: "var(--ink-dim)" }}>Actual Vault Balance</p>
                    <p className="tabular-nums font-medium mt-0.5" style={{ color: "var(--ink)" }}>
                      {formatStroops(snapshot.protocolState.actualRwaBalance, 4)} mockUSDY
                    </p>
                    <p className="font-mono text-[10.5px]" style={{ color: "var(--ink-dim)" }}>
                      actual_rwa_balance
                    </p>
                  </div>
                  <div className="text-right">
                    <p style={{ color: "var(--ink-dim)" }}>Owed to Sellers</p>
                    <p className="tabular-nums font-medium mt-0.5" style={{ color: "var(--ink)" }}>
                      {formatStroops(snapshot.protocolState.recordedRwaBalance, 4)} mockUSDY
                    </p>
                    <p className="font-mono text-[10.5px]" style={{ color: "var(--ink-dim)" }}>
                      recorded_rwa_balance
                    </p>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            /* Open Exit Form */
            <form
              data-testid="app-open-exit-form"
              data-demo={isSimulated ? "simulated" : undefined}
              onSubmit={(e) => {
                e.preventDefault();
                void handleOpenExit();
              }}
              className="rounded-[12px] p-5 space-y-4"
              style={{
                backgroundColor: "var(--surface)",
                border: "1px solid var(--line)",
              }}
            >
              <div>
                <p className="sluice-eyebrow">Create 24/7 Instant Exit Order</p>
                <h2
                  className="mt-1 text-[20px] font-medium tracking-[-0.02em]"
                  style={{ color: "var(--ink)" }}
                >
                  Escrow mockUSDY for Dutch Auction
                </h2>
                <p className="mt-1 text-[13px]" style={{ color: "var(--ink-secondary)" }}>
                  Escrows your mockUSDY into sluice-settlement and starts a 0.50% → 8.00% discount
                  Dutch Auction (9950 → 9200 bps).
                </p>
              </div>

              <div>
                <label
                  htmlFor="rwa-amount-input"
                  className="inline-flex items-center gap-1.5 text-[12px] font-medium mb-1.5"
                  style={{ color: "var(--ink)" }}
                >
                  <TokenIcon asset="usdy" size="xs" roundedFull />
                  <span>RWA Amount (mockUSDY)</span>
                </label>
                <input
                  id="rwa-amount-input"
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={previewRwaInput}
                  onChange={(e) => setPreviewRwaInput(e.target.value)}
                  className="tabular-nums w-full rounded-[8px] px-3.5 py-2.5 text-[15px] font-medium outline-none"
                  style={{
                    backgroundColor: "var(--canvas)",
                    color: "var(--ink)",
                    border: "1px solid var(--line-strong)",
                  }}
                />
              </div>

              <div>
                <span
                  className="block text-[12px] font-medium mb-1.5"
                  style={{ color: "var(--ink)" }}
                >
                  Auction Decay Window (9950 &rarr; 9200 bps)
                </span>
                <div className="grid grid-cols-4 gap-2">
                  {DURATION_PRESETS.map((preset) => {
                    const active = previewDurationSecs === preset.seconds;
                    return (
                      <button
                        key={preset.seconds}
                        type="button"
                        onClick={() => setPreviewDurationSecs(preset.seconds)}
                        className="sluice-btn tabular-nums min-h-[40px] rounded-[8px] text-[13px] font-medium cursor-pointer"
                        style={{
                          backgroundColor: active ? "var(--action-bg)" : "var(--canvas)",
                          color: active ? "var(--action-ink)" : "var(--ink)",
                          border: active
                            ? "1px solid var(--action-bg)"
                            : "1px solid var(--line)",
                        }}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div
                className="rounded-[10px] p-3.5 space-y-2 text-[13px]"
                style={{
                  backgroundColor: "var(--canvas)",
                  border: "1px solid var(--line)",
                }}
              >
                <div className="flex justify-between">
                  <span style={{ color: "var(--ink-dim)" }}>Start Quote (99.50%)</span>
                  <span className="tabular-nums font-medium" style={{ color: "var(--ink)" }}>
                    {formatStroops(previewQuote.startQuote, 4)} USDC
                  </span>
                </div>
                <div className="flex justify-between">
                  <span style={{ color: "var(--ink-dim)" }}>Floor Clamp (92.00%)</span>
                  <span className="tabular-nums font-medium" style={{ color: "var(--accent-text)" }}>
                    {formatStroops(previewQuote.floorQuote, 4)} USDC
                  </span>
                </div>
              </div>

              <button
                type="submit"
                disabled={isFrozen || txBusy}
                className="sluice-btn inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full px-5 text-[13px] font-medium cursor-pointer disabled:opacity-65 disabled:cursor-not-allowed"
                style={{
                  backgroundColor: "var(--action-bg)",
                  color: "var(--action-ink)",
                }}
              >
                {txBusy && txAction === "open" ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Wallet className="h-4 w-4" aria-hidden="true" />
                )}
                <span>
                  {isFrozen
                    ? "Escrow Halted (Protocol Frozen)"
                    : txBusy && txAction === "open"
                      ? STAGE_LABELS[txStage]
                      : address
                        ? "Sign & Open Exit Order"
                        : "Connect Wallet to Open Exit"}
                </span>
              </button>

              {txAction === "open" && txStage === "error" && txError && (
                <p
                  role="alert"
                  className="rounded-[8px] px-3 py-2 text-[12px]"
                  style={{
                    backgroundColor: "var(--status-frozen-bg)",
                    color: "var(--status-frozen)",
                    border: "1px solid var(--status-frozen-border)",
                  }}
                >
                  {txError}
                </p>
              )}

              {txAction === "open" && txReceipt && (
                <div
                  className="rounded-[8px] px-3.5 py-2.5 text-[12px] flex items-center justify-between gap-2"
                  style={{
                    backgroundColor: "var(--status-active-bg)",
                    color: "var(--status-active)",
                    border: "1px solid var(--status-active-border)",
                  }}
                >
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    Exit opened ({truncateAddress(txReceipt.hash, 6, 5)})
                  </span>
                  <a
                    href={txReceipt.explorerUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 underline underline-offset-2 font-medium"
                  >
                    <span>Explorer</span>
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                </div>
              )}
            </form>
          )}
        </section>

        {/* Right Column: Sticky Dutch Auction Inspector (normal flow on mobile 390x844) */}
        <section
          data-testid="app-auction-inspector"
          data-demo={isSimulated ? "simulated" : undefined}
          aria-label="Dutch Auction Inspector"
          className="w-full flex-1 lg:sticky lg:top-[88px] lg:self-start"
        >
          <div
            key={mode === "open" ? "preview-open" : `order-${selectedOrder?.orderId ?? "none"}`}
            className="sluice-wipe rounded-[14px] p-5 sm:p-7 space-y-5"
            style={{
              backgroundColor: "var(--surface)",
              border: "1px solid var(--line-strong)",
              boxShadow: "var(--shadow-deep)",
            }}
          >
            {mode === "open" ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="sluice-eyebrow">Exit Parameter Preview</p>
                    <h2
                      className="tabular-nums mt-1 inline-flex items-center gap-2 text-[clamp(1.25rem,1.9vw,1.75rem)] font-medium leading-[1.12] tracking-[-0.02em]"
                      style={{ color: "var(--ink)" }}
                    >
                      <TokenIcon asset="usdy" size="sm" roundedFull />
                      <span>{previewRwaInput || "0"} mockUSDY &rarr;</span>
                      <TokenIcon asset="usdc" size="sm" roundedFull />
                      <span>USDC</span>
                    </h2>
                  </div>
                  <StatusBadge variant="auction" label="9950 → 9200 bps Decay" />
                </div>

                <DutchAuctionCurve
                  startBps={9950}
                  floorBps={9200}
                  currentBps={9950}
                  progressPct={0}
                  durationSecs={previewDurationSecs}
                />

                <div className="grid grid-cols-2 gap-4">
                  <div
                    className="rounded-[10px] p-4"
                    style={{
                      backgroundColor: "var(--canvas)",
                      border: "1px solid var(--line)",
                    }}
                  >
                    <p className="sluice-eyebrow">Initial Unit Price</p>
                    <p
                      className="tabular-nums mt-1.5 text-[clamp(1.5rem,2.2vw,1.875rem)] font-medium"
                      style={{ color: "var(--accent)" }}
                    >
                      {formatUsdFromStroops(previewQuote.startUnit, 5)}
                    </p>
                    <p className="mt-1 text-[12px]" style={{ color: "var(--ink-dim)" }}>
                      99.50% of dual-oracle price
                    </p>
                  </div>
                  <div
                    className="rounded-[10px] p-4"
                    style={{
                      backgroundColor: "var(--canvas)",
                      border: "1px solid var(--line)",
                    }}
                  >
                    <p className="sluice-eyebrow">Hard Floor Unit Price</p>
                    <p
                      className="tabular-nums mt-1.5 text-[clamp(1.5rem,2.2vw,1.875rem)] font-medium"
                      style={{ color: "var(--ink)" }}
                    >
                      {formatUsdFromStroops(previewQuote.floorUnit, 5)}
                    </p>
                    <p className="mt-1 text-[12px]" style={{ color: "var(--ink-dim)" }}>
                      92.00% clamp after {formatDurationSeconds(previewDurationSecs)}
                    </p>
                  </div>
                </div>
              </>
            ) : selectedOrder && selectedQuote ? (
              <>
                {/* Inspector Header */}
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="sluice-eyebrow">Dutch Auction Inspector</span>
                      <span
                        className="tabular-nums rounded-[4px] px-1.5 py-0.5 font-mono text-[11px]"
                        style={{
                          backgroundColor: "var(--canvas)",
                          color: "var(--ink-secondary)",
                          border: "1px solid var(--line)",
                        }}
                      >
                        ORDER #{selectedOrder.orderId}
                      </span>
                    </div>
                    <h2
                      className="tabular-nums mt-1.5 inline-flex items-center gap-2 text-[clamp(1.375rem,2vw,1.75rem)] font-medium leading-[1.12] tracking-[-0.02em]"
                      style={{ color: "var(--ink)" }}
                    >
                      <TokenIcon asset="usdy" size="md" roundedFull />
                      <span>{formatStroops(selectedOrder.rwaAmount, 4)} mockUSDY</span>
                    </h2>
                  </div>

                  <StatusBadge
                    variant={
                      selectedOrder.status === "Open"
                        ? "auction"
                        : selectedOrder.status === "Filled"
                          ? "filled"
                          : "cancelled"
                    }
                    label={
                      selectedOrder.status === "Open"
                        ? selectedQuote.atFloor
                          ? "Auction Live · Floor Reached"
                          : "Auction Live"
                        : selectedOrder.status
                    }
                  />
                </div>

                {/* Live Valuation Readout */}
                <div className="space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div
                    className="rounded-[10px] p-4"
                    style={{
                      backgroundColor: "var(--canvas)",
                      border: "1px solid var(--line)",
                    }}
                  >
                    <p className="sluice-eyebrow">Current Exit Discount</p>
                    <p
                      className="tabular-nums mt-1.5 text-[clamp(1.5rem,2.2vw,1.875rem)] font-medium leading-[1.1]"
                      style={{ color: "var(--accent)" }}
                    >
                      {((10_000 - selectedQuote.discountBps) / 100).toFixed(2)}%
                    </p>
                    <p className="tabular-nums mt-1 text-[12px]" style={{ color: "var(--ink-dim)" }}>
                      {selectedQuote.discountBps} bps ({formatBpsAsPercent(selectedQuote.discountBps)}{" "}
                      of oracle · {formatDiscountFromPar(selectedQuote.discountBps)})
                    </p>
                  </div>

                  <div
                    className="rounded-[10px] p-4"
                    style={{
                      backgroundColor: "var(--canvas)",
                      border: "1px solid var(--line)",
                    }}
                  >
                    <p className="sluice-eyebrow">Unit Price</p>
                    <p
                      className="tabular-nums mt-1.5 text-[clamp(1.5rem,2.2vw,1.875rem)] font-medium leading-[1.1]"
                      style={{ color: "var(--ink)" }}
                    >
                      {formatUsdFromStroops(selectedQuote.unitPrice, 5)}
                    </p>
                    <p className="mt-1 text-[12px]" style={{ color: "var(--ink-dim)" }}>
                      USDC per mockUSDY
                    </p>
                  </div>

                  <div
                    className="rounded-[10px] p-4"
                    style={{
                      backgroundColor: "var(--canvas)",
                      border: "1px solid var(--line)",
                    }}
                  >
                    <div className="flex items-center gap-1.5">
                      <TokenIcon asset="usdc" size="xs" roundedFull />
                      <p className="sluice-eyebrow">Exact Fill Quote</p>
                    </div>
                    <p
                      className="tabular-nums mt-1.5 text-[clamp(1.5rem,2.2vw,1.875rem)] font-medium leading-[1.1]"
                      style={{ color: "var(--ink)" }}
                    >
                      {formatStroops(selectedQuote.quoteAmount, 4)}
                    </p>
                    <p className="mt-1 text-[12px]" style={{ color: "var(--ink-dim)" }}>
                      USDC to seller (1-tx)
                    </p>
                  </div>
                </div>
                <p className="text-[12.5px] leading-[1.5]" style={{ color: "var(--ink-secondary)" }}>
                  LP competition stops the auction early near 0.50% discount (9950 bps); the 8.00%
                  floor (9200 bps) is the maximum seller protection cap.
                </p>
                </div>

                {/* Live 2px Terracotta Progress Bar */}
                <div>
                  <div
                    className="flex items-center justify-between text-[12px] mb-1.5"
                    style={{ color: "var(--ink-secondary)" }}
                  >
                    <span className="tabular-nums">
                      Elapsed: {formatDurationSeconds(selectedQuote.elapsedSecs)} /{" "}
                      {formatDurationSeconds(selectedOrder.durationSecs)}
                    </span>
                    <span className="tabular-nums font-medium">
                      {selectedQuote.atFloor
                        ? "Floor clamped at 9200 bps"
                        : `${formatDurationSeconds(selectedQuote.remainingSecs)} until floor`}
                    </span>
                  </div>
                  <div
                    className="h-[2px] w-full overflow-hidden rounded-full"
                    style={{ backgroundColor: "var(--line-subtle)" }}
                  >
                    <div
                      className="sluice-progress-fill h-full"
                      style={{
                        width: `${selectedQuote.progressPct}%`,
                        backgroundColor: "var(--accent)",
                      }}
                    />
                  </div>
                </div>

                {/* SVG Linear Decay Curve */}
                <DutchAuctionCurve
                  startBps={selectedOrder.startBps}
                  floorBps={selectedOrder.floorBps}
                  currentBps={selectedQuote.discountBps}
                  progressPct={selectedQuote.progressPct}
                  durationSecs={selectedOrder.durationSecs}
                />

                {/* Deterministic max_quote_amount + Surplus Refund Notice */}
                <div
                  className="rounded-[10px] p-4 space-y-2 text-[13px]"
                  style={{
                    backgroundColor: "var(--surface-subtle)",
                    border: "1px solid var(--line)",
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium" style={{ color: "var(--ink)" }}>
                      Max Quote Cap (max_quote_amount, +0.25% buffer)
                    </span>
                    <span
                      className="tabular-nums font-mono font-medium"
                      style={{ color: "var(--ink)" }}
                    >
                      {formatStroops(selectedQuote.maxQuoteAmount, 4)} USDC
                    </span>
                  </div>
                  <p className="leading-[1.55]" style={{ color: "var(--ink-secondary)" }}>
                    For Soroban auth-tree stability during live decay,{" "}
                    <code className="font-mono text-[12px]">fill_exit</code> pulls{" "}
                    <code className="font-mono text-[12px]">max_quote_amount</code>, forwards the
                    exact ledger-time <code className="font-mono text-[12px]">quote_amount</code>{" "}
                    to the seller, and refunds the unused surplus back to the taker in the same
                    atomic transaction.
                  </p>
                </div>

                {/* Live 1-tx Fill Exit Action CTA */}
                <div className="space-y-2.5">
                  <button
                    type="button"
                    onClick={() => void handleFillExit()}
                    disabled={
                      selectedOrder.status !== "Open" ||
                      isFrozen ||
                      snapshot.oracleHealth !== "Healthy" ||
                      txBusy
                    }
                    data-testid="app-fill-exit-btn"
                    className="sluice-btn inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full px-6 text-[13px] font-medium cursor-pointer disabled:opacity-65 disabled:cursor-not-allowed"
                    style={{
                      backgroundColor: "var(--action-bg)",
                      color: "var(--action-ink)",
                    }}
                  >
                    {txBusy && txAction === "fill" ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Wallet className="h-4 w-4" aria-hidden="true" />
                    )}
                    <span>
                      {selectedOrder.status !== "Open"
                        ? `Order #${selectedOrder.orderId} Already ${selectedOrder.status}`
                        : isFrozen
                          ? "Settlement Halted (Protocol Frozen)"
                          : snapshot.oracleHealth !== "Healthy"
                            ? "Quotes Paused (Oracle Degraded)"
                            : txBusy && txAction === "fill"
                              ? STAGE_LABELS[txStage]
                              : address
                                ? `Fill Order #${selectedOrder.orderId} (Max ${formatStroops(selectedQuote.maxQuoteAmount, 4)} USDC)`
                                : "Connect Wallet to Fill Exit"}
                    </span>
                  </button>

                  {txAction === "fill" && txStage === "error" && txError && (
                    <p
                      role="alert"
                      className="rounded-[8px] px-3.5 py-2.5 text-[12px]"
                      style={{
                        backgroundColor: "var(--status-frozen-bg)",
                        color: "var(--status-frozen)",
                        border: "1px solid var(--status-frozen-border)",
                      }}
                    >
                      {txError}
                    </p>
                  )}

                  {txAction === "fill" && txReceipt && (
                    <div
                      className="rounded-[8px] px-3.5 py-2.5 text-[12px] flex flex-wrap items-center justify-between gap-2"
                      style={{
                        backgroundColor: "var(--status-active-bg)",
                        color: "var(--status-active)",
                        border: "1px solid var(--status-active-border)",
                      }}
                    >
                      <span className="inline-flex items-center gap-1.5 font-medium">
                        <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                        Atomic settlement confirmed ({truncateAddress(txReceipt.hash, 8, 6)})
                      </span>
                      <a
                        href={txReceipt.explorerUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 underline underline-offset-2 font-medium"
                      >
                        <span>View on Stellar Expert</span>
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    </div>
                  )}

                  <div
                    className="flex flex-wrap items-center justify-between gap-2 pt-2 text-[12px]"
                    style={{
                      borderTop: "1px solid var(--line-subtle)",
                      color: "var(--ink-dim)",
                    }}
                  >
                    <span className="font-mono">
                      Settlement: {truncateAddress(DEPLOYMENT.contracts.sluiceSettlement, 8, 6)}
                    </span>
                    <a
                      href={`${EXPLORER_BASE}/contract/${DEPLOYMENT.contracts.sluiceSettlement}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 underline underline-offset-2"
                      style={{ color: "var(--ink-secondary)" }}
                    >
                      <span>Inspect on Stellar Expert</span>
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  </div>
                </div>
              </>
            ) : (
              <p className="text-[14px]" style={{ color: "var(--ink-secondary)" }}>
                Select an exit order to inspect its live Dutch Auction decay.
              </p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
