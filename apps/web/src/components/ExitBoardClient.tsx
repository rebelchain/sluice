"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { CheckCircle2, ExternalLink, Loader2, Wallet } from "lucide-react";
import {
  DEMO_MODE,
  DEMO_TX_NOTICE,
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
  formatDurationSeconds,
  formatStroops,
  formatUsdFromStroops,
  truncateAddress,
} from "@/lib/format";
import { reserveStatus } from "@/lib/reserve";
import { StatusBadge } from "./StatusBadge";
import { OracleHealthStrip } from "./OracleHealthStrip";
import { DutchAuctionCurve, discountOff } from "./DutchAuctionCurve";
import { Arrive, Details, FallbackBanner, FrozenBanner, PageHead, WAITING, after, muted } from "./PageParts";
import { TokenIcon } from "./TokenIcon";

interface ExitBoardClientProps {
  /** A finished reading, or none while `pending` is still out. */
  initialSnapshot?: ExitBoardSnapshot;
  pending?: Promise<ExitBoardSnapshot>;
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

/** The order the desk opens on: the first one still open. */
const firstPick = (orders: ExitOrderSnapshot[]) =>
  (orders.find((o) => o.status === "Open") ?? orders[0])?.orderId ?? null;

const DONE_SHOWN = 3;

const orderBadge = (status: ExitOrderSnapshot["status"]) => (status === "Filled" ? "filled" : "cancelled");

export function ExitBoardClient({ initialSnapshot, pending }: ExitBoardClientProps) {
  const { address, connect, signTransaction } = useWallet();
  const [reading, setSnapshot] = useState<ExitBoardSnapshot | null>(initialSnapshot ?? null);
  const [nowSecs, setNowSecs] = useState<number>(initialSnapshot?.fetchedAt ?? 0);
  const [refreshing, setRefreshing] = useState(false);
  const [showAll, setShowAll] = useState(false);
  // Set once a visitor picks an order, so that only a change fades in, never the first paint.
  const [picked, setPicked] = useState(false);
  const waiting = reading === null;
  const snapshot = reading ?? WAITING;

  const [mode, setMode] = useState<"orders" | "open">("orders");
  const [selectedOrderId, setSelectedOrderId] = useState<number | null>(() =>
    firstPick(initialSnapshot?.orders ?? []),
  );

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

  const handleArrive = (first: ExitBoardSnapshot) => {
    setSnapshot(first);
    setNowSecs(first.fetchedAt);
    setSelectedOrderId(firstPick(first.orders));
  };

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const next = await readExitBoardSnapshot(6500);
      setSnapshot(next);
      setNowSecs(next.fetchedAt);
      setSelectedOrderId((prev) =>
        prev !== null && next.orders.some((o) => o.orderId === prev) ? prev : firstPick(next.orders),
      );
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

  const openOrders = snapshot.orders.filter((o) => o.status === "Open");
  const doneOrders = snapshot.orders.filter((o) => o.status !== "Open");
  // Without a reference price there is no quote to show, only the order.
  const priced = snapshot.oraclePrice !== null;
  const quoted = (raw: string) => (priced ? formatStroops(raw, 4) : "—");

  const select = (order: ExitOrderSnapshot) => {
    setSelectedOrderId(order.orderId);
    setPicked(true);
    // The card sits above this list on a narrow screen.
    if (order.status !== "Open" && window.innerWidth < 1024) {
      const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      document.getElementById("app-panel")?.scrollIntoView({ behavior: still ? "auto" : "smooth" });
    }
  };

  const isFrozen = snapshot.protocolState.status === "Frozen";
  const isSimulated = snapshot.dataSource === "simulated";
  const reserves = reserveStatus(snapshot.protocolState);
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

  const txFeedback = (action: "open" | "fill") => {
    if (txAction !== action) return null;
    return (
      <>
        {txStage === "error" && txError && (
          <p
            role="alert"
            className="mt-3 rounded-[14px] px-4 py-3 text-[14px] [overflow-wrap:anywhere]"
            style={{ backgroundColor: "var(--status-frozen-bg)", color: "var(--status-frozen)" }}
          >
            {txError}
          </p>
        )}
        {txReceipt && (
          <p
            role="status"
            className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-[14px] px-4 text-[14px] font-medium"
            style={{ backgroundColor: "var(--status-active-bg)", color: "var(--status-active)" }}
          >
            <span className="inline-flex min-h-[44px] items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              {action === "open" ? "Exit opened" : "Bought in one transaction"} ({truncateAddress(txReceipt.hash, 6, 5)})
            </span>
            <a
              href={txReceipt.explorerUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-[44px] items-center gap-1 underline underline-offset-2"
            >
              View on Stellar Expert
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          </p>
        )}
      </>
    );
  };

  const settlementLink = (
    <a
      className="inline-flex min-h-[44px] items-center underline underline-offset-[3px]"
      href={`${EXPLORER_BASE}/contract/${DEPLOYMENT.contracts.sluiceSettlement}`}
      target="_blank"
      rel="noreferrer"
    >
      Settlement contract {truncateAddress(DEPLOYMENT.contracts.sluiceSettlement, 6, 4)}
    </a>
  );

  const tab = (value: "orders" | "open", label: string) => (
    <button
      type="button"
      aria-pressed={mode === value}
      onClick={() => {
        setMode(value);
        setPicked(true);
      }}
      className="min-h-[48px] cursor-pointer rounded-[14px] text-[16px] font-medium transition-colors duration-200"
      style={mode === value ? { background: "var(--action-bg)", color: "var(--dark-ink)" } : { color: "var(--ink)" }}
    >
      {label}
    </button>
  );

  // Said in words where the large figure would be: a lone dash of that size reads as a broken line.
  const noPrice = (
    <p className="mt-1 flex min-h-[44px] items-center text-[24px] font-semibold sm:min-h-[60px] sm:text-[28px]" style={muted}>
      No price
    </p>
  );
  const bigFigure = "tabular-nums mt-1 text-[44px] font-semibold leading-none tracking-[-0.03em] sm:text-[60px]";
  const unit = "text-[20px] font-medium tracking-normal";
  const swap = picked ? "sl-swap" : undefined;
  const rowStyle = (selected: boolean) =>
    selected ? { background: "var(--inner)", boxShadow: "var(--shadow-soft)" } : undefined;

  const panel = () => {
    if (mode === "open") {
      return (
        <div key="preview" className={swap}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="t-h3">What you would get</h2>
            <span className="text-[14px]" style={muted}>Preview</span>
          </div>
          <div className="sl-inner mt-5 !p-5 sm:!p-7">
            <p style={muted}>If a buyer takes it at once</p>
            {!waiting && !priced ? (
              noPrice
            ) : (
              <>
                <p className={bigFigure}>
                  {waiting ? "…" : quoted(previewQuote.startQuote)} <span className={unit} style={muted}>USDC</span>
                </p>
                <p className="mt-3" style={muted}>
                  Lowest price:{" "}
                  <strong className="tabular-nums" style={{ color: "var(--ink)" }}>
                    {waiting ? "…" : quoted(previewQuote.floorQuote)} USDC
                  </strong>
                  , after {formatDurationSeconds(previewDurationSecs)}, at the current reference price.
                </p>
              </>
            )}
            <div className="mt-7">
              <DutchAuctionCurve startBps={9950} floorBps={9200} currentBps={9950} progressPct={0} />
            </div>
          </div>
          <Details>
            <p>
              Your mockUSDY moves into <code className="font-mono text-[13px]">sluice-settlement</code> and a Dutch
              Auction runs from 9950 to 9200 bps of the reference price.
            </p>
            {!waiting && priced && (
              <p className="tabular-nums">
                Unit price starts at {formatUsdFromStroops(previewQuote.startUnit, 5)} and stops at{" "}
                {formatUsdFromStroops(previewQuote.floorUnit, 5)}.
              </p>
            )}
            {settlementLink}
          </Details>
        </div>
      );
    }

    if (!waiting && (!selectedOrder || !selectedQuote)) {
      return (
        <>
          <p style={muted}>No exit orders yet. Open one under Sell.</p>
          {txFeedback("open")}
        </>
      );
    }

    const open = selectedOrder === null || selectedOrder.status === "Open";
    const atFloor = selectedQuote?.atFloor ?? false;
    const amount = selectedOrder ? formatStroops(selectedOrder.rwaAmount, 2) : "…";

    return (
      <div key={selectedOrder?.orderId ?? "waiting"} className={swap}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="t-h3">Order {selectedOrder?.orderId ?? "…"}</h2>
          {selectedOrder ? (
            <StatusBadge
              variant={open ? "auction" : orderBadge(selectedOrder.status)}
              label={open ? (atFloor ? "Lowest price reached" : "Price dropping") : selectedOrder.status}
            />
          ) : (
            <span className="text-[14px]" style={muted}>Reading Stellar Testnet…</span>
          )}
        </div>

        {open ? (
          <>
            <div className="sl-inner mt-5 !p-5 sm:!p-7">
              <div className="grid gap-5 sm:grid-cols-[1fr_auto] sm:items-end">
                <div>
                  <p style={muted}>Pay now</p>
                  {selectedQuote && !priced ? (
                    noPrice
                  ) : (
                    <p className={bigFigure}>
                      {selectedQuote ? quoted(selectedQuote.quoteAmount) : "…"}{" "}
                      <span className={unit} style={muted}>USDC</span>
                    </p>
                  )}
                </div>
                <div className="sm:text-right">
                  <p style={muted}>You receive</p>
                  <p className="tabular-nums mt-1 text-[22px] font-semibold">{amount} mockUSDY</p>
                </div>
              </div>
              <div className="mt-7">
                {selectedOrder && selectedQuote ? (
                  <DutchAuctionCurve
                    startBps={selectedOrder.startBps}
                    floorBps={selectedOrder.floorBps}
                    currentBps={selectedQuote.discountBps}
                    progressPct={selectedQuote.progressPct}
                  />
                ) : (
                  // The room the curve and its two labels will take.
                  <div aria-hidden="true">
                    <div className="aspect-[600/124]" />
                    <p className="mt-1 text-[14px]">&nbsp;</p>
                  </div>
                )}
              </div>
              <p className="tabular-nums mt-4 border-t pt-4" style={{ borderColor: "var(--line-subtle)" }}>
                {selectedQuote ? (
                  <>
                    <strong className="font-semibold" style={{ color: "var(--accent-text)" }}>
                      {discountOff(selectedQuote.discountBps)} off
                    </strong>
                    <span style={muted}>
                      {atFloor
                        ? ". The price will not drop further."
                        : `. Lowest price in ${formatDurationSeconds(selectedQuote.remainingSecs)}.`}
                    </span>
                  </>
                ) : (
                  <span style={muted}>Reading the price…</span>
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleFillExit()}
              disabled={waiting || isFrozen || snapshot.oracleHealth !== "Healthy" || txBusy}
              data-testid="app-fill-exit-btn"
              className="sluice-btn sl-btn sl-btn-primary mt-5 w-full"
            >
              {txBusy && txAction === "fill" ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Wallet className="h-4 w-4" aria-hidden="true" />
              )}
              <span>
                {isFrozen
                  ? "Buying halted: protocol frozen"
                  : snapshot.oracleHealth !== "Healthy"
                    ? "Buying paused: no healthy price"
                    : txBusy && txAction === "fill"
                      ? STAGE_LABELS[txStage]
                      : address && selectedQuote
                        ? `Buy for up to ${formatStroops(selectedQuote.maxQuoteAmount, 4)} USDC`
                        : "Connect wallet to buy"}
              </span>
            </button>
          </>
        ) : (
          <div className="sl-inner mt-5 !p-5 sm:!p-7">
            <p style={muted}>Amount</p>
            <p className={bigFigure}>
              {amount} <span className={unit} style={muted}>mockUSDY</span>
            </p>
            <p className="mt-4" style={muted}>
              This order is {selectedOrder.status.toLowerCase()} and can no longer be bought.
            </p>
          </div>
        )}
        {txFeedback("fill")}
        {txFeedback("open")}
        {open && (
          <p className="mt-3 text-center text-[15px]" style={muted}>
            No Testnet tokens?{" "}
            <Link href="/judge" className="inline-flex min-h-[44px] items-center underline underline-offset-[3px]" style={{ color: "var(--ink)" }}>
              Try the live demo
            </Link>
          </p>
        )}
        {/* The room "Technical details" will take, so that nothing below moves. */}
        {waiting && <div aria-hidden="true" className="mt-3 h-[44px]" />}
        {selectedOrder && selectedQuote && (
          <Details>
            <p className="tabular-nums">
              Seller {truncateAddress(selectedOrder.seller)}. Duration {formatDurationSeconds(selectedOrder.durationSecs)}.
              {open && ` Elapsed ${formatDurationSeconds(selectedQuote.elapsedSecs)}.`}
            </p>
            {open && priced && (
              <>
                <p className="tabular-nums">
                  Unit price {formatUsdFromStroops(selectedQuote.unitPrice, 5)}, {selectedQuote.discountBps} bps of the
                  reference price. The auction runs from {selectedOrder.startBps} to {selectedOrder.floorBps} bps.
                  Competing buyers can end it early.
                </p>
                <p className="tabular-nums">
                  <code className="font-mono text-[13px]">fill_exit</code> takes at most{" "}
                  {formatStroops(selectedQuote.maxQuoteAmount, 4)} USDC (
                  <code className="font-mono text-[13px]">max_quote_amount</code>, +0.25%), pays the seller the exact
                  price (<code className="font-mono text-[13px]">quote_amount</code>), and returns the rest in the same
                  transaction.
                </p>
              </>
            )}
            {settlementLink}
          </Details>
        )}
      </div>
    );
  };

  return (
    <div className="sl-wrap pb-6">
      {pending && <Arrive pending={pending} onArrive={handleArrive} onFail={() => void handleRefresh()} />}
      <PageHead
        tag="Exit desk"
        note="24/7, one transaction"
        lines={["The price drops", "until someone buys"]}
        lead="Sell mockUSDY for USDC, or buy from someone who is selling."
        retry={isSimulated}
        busy={refreshing || waiting}
        onRefresh={handleRefresh}
        badge={
          waiting ? (
            <span className="text-[14px]" style={muted}>Reading Stellar Testnet…</span>
          ) : (
            <StatusBadge testId="app-protocol-status" simulated={isSimulated} variant={reserves.variant} label={reserves.label} />
          )
        }
      />
      {isFrozen && (
        <FrozenBanner>
          Escrow deficit of <strong>{formatStroops(snapshot.protocolState.deficit, 4)} mockUSDY</strong> recorded
          on-chain. New exits and fills are halted until reserves are replenished.
        </FrozenBanner>
      )}
      {isSimulated && <FallbackBanner reason={snapshot.fallbackReason} busy={refreshing} onRetry={handleRefresh} />}

      <div className="mt-9 grid items-start gap-4 lg:grid-cols-[390px_minmax(0,1fr)]">
        <div className="max-lg:contents lg:space-y-4">
          <div className="sl-enter grid grid-cols-2 gap-1 rounded-[18px] p-1.5" style={{ background: "var(--surface)", ...after(440) }}>
            {tab("orders", "Orders")}
            {tab("open", "Sell")}
          </div>
          {mode === "orders" ? (
            <>
              <div className="sl-card sl-enter !p-3" style={after(500)}>
                <h2 className="px-3 pb-2 pt-2 text-[16px] font-medium">
                  Open now {waiting ? "" : `(${openOrders.length})`}
                </h2>
                {waiting ? (
                  <p className="flex min-h-[82px] items-center px-4" style={muted}>Reading orders…</p>
                ) : (
                  openOrders.length === 0 && (
                    <p className="px-3 pb-3" style={muted}>
                      {snapshot.orders.length === 0 ? "No exit orders found on-chain." : "No open orders."} Start one under Sell.
                    </p>
                  )
                )}
                {openOrders.map((order) => {
                  const quote = computeDutchAuctionQuote(order, referenceOraclePrice, nowSecs);
                  const selected = selectedOrder?.orderId === order.orderId;
                  return (
                    <button
                      key={order.orderId}
                      type="button"
                      data-testid={`app-order-row-${order.orderId}`}
                      data-demo={isSimulated ? "simulated" : undefined}
                      aria-pressed={selected}
                      onClick={() => select(order)}
                      className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-[18px] p-4 text-left transition-colors duration-200"
                      style={rowStyle(selected)}
                    >
                      <span className="flex items-center gap-3">
                        <TokenIcon asset="usdy" size="lg" roundedFull />
                        <span>
                          <strong className="tabular-nums block text-[18px] font-semibold">
                            {formatStroops(order.rwaAmount, 2)} mockUSDY
                          </strong>
                          <span className="text-[14px]" style={muted}>Order {order.orderId}</span>
                        </span>
                      </span>
                      <span className="text-right">
                        <strong className="tabular-nums block text-[18px] font-semibold">
                          {quoted(quote.quoteAmount)}
                          <span className="sr-only"> USDC</span>
                        </strong>
                        <span className="tabular-nums text-[14px]" style={{ color: "var(--accent-text)" }}>
                          {discountOff(quote.discountBps)} off
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
              {(waiting || doneOrders.length > 0) && (
                <div className="sl-card sl-enter !p-3 max-lg:order-3" style={after(560)}>
                  <h2 className="px-3 pb-1 pt-2 text-[16px] font-medium">Done {waiting ? "" : `(${doneOrders.length})`}</h2>
                  {waiting && <p className="flex min-h-[188px] items-center px-3" style={muted}>Reading orders…</p>}
                  {(showAll ? doneOrders : doneOrders.slice(0, DONE_SHOWN)).map((order) => {
                    const selected = selectedOrder?.orderId === order.orderId;
                    return (
                      <button
                        key={order.orderId}
                        type="button"
                        data-testid={`app-order-row-${order.orderId}`}
                        data-demo={isSimulated ? "simulated" : undefined}
                        aria-pressed={selected}
                        onClick={() => select(order)}
                        className="flex min-h-[48px] w-full cursor-pointer items-center justify-between gap-3 rounded-[14px] px-3 text-left text-[15px]"
                        style={rowStyle(selected)}
                      >
                        <span className="tabular-nums">
                          Order {order.orderId}
                          <span style={muted}> · {formatStroops(order.rwaAmount, 2)} mockUSDY</span>
                        </span>
                        <StatusBadge variant={orderBadge(order.status)} label={order.status} />
                      </button>
                    );
                  })}
                  {doneOrders.length > DONE_SHOWN && (
                    <button
                      type="button"
                      aria-expanded={showAll}
                      onClick={() => setShowAll((v) => !v)}
                      className="min-h-[44px] w-full cursor-pointer rounded-[14px] text-[15px] font-medium underline underline-offset-[3px]"
                    >
                      {showAll ? "Show fewer" : `Show all ${doneOrders.length}`}
                    </button>
                  )}
                </div>
              )}
            </>
          ) : (
            <form
              data-testid="app-open-exit-form"
              data-demo={isSimulated ? "simulated" : undefined}
              onSubmit={(e) => {
                e.preventDefault();
                void handleOpenExit();
              }}
              className="sl-card sl-swap space-y-5"
            >
              <h2 className="t-h3">Start an exit</h2>
              <label className="block">
                <span className="text-[15px]" style={muted}>You sell</span>
                <span
                  className="mt-1.5 flex items-center gap-3 rounded-[18px] px-4 focus-within:outline focus-within:outline-2 focus-within:outline-[var(--accent-text)]"
                  style={{ background: "var(--inner)", boxShadow: "var(--shadow-soft)" }}
                >
                  <TokenIcon asset="usdy" size="md" roundedFull />
                  <input
                    id="rwa-amount-input"
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={previewRwaInput}
                    onChange={(e) => setPreviewRwaInput(e.target.value)}
                    className="tabular-nums min-h-[64px] w-full min-w-0 bg-transparent text-[28px] font-semibold outline-none"
                  />
                  <span style={muted}>mockUSDY</span>
                </span>
              </label>
              <fieldset>
                <legend className="text-[15px]" style={muted}>Price drops over</legend>
                <div className="mt-1.5 grid grid-cols-4 gap-2">
                  {DURATION_PRESETS.map((preset) => {
                    const active = previewDurationSecs === preset.seconds;
                    return (
                      <button
                        key={preset.seconds}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setPreviewDurationSecs(preset.seconds)}
                        className="sluice-btn tabular-nums min-h-[48px] cursor-pointer rounded-[14px] font-medium"
                        style={active ? { background: "var(--action-bg)", color: "var(--dark-ink)" } : { background: "var(--soft)" }}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </fieldset>
              <div>
                <button type="submit" disabled={waiting || isFrozen || txBusy} className="sluice-btn sl-btn sl-btn-primary w-full">
                  {txBusy && txAction === "open" ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Wallet className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>
                    {isFrozen
                      ? "Selling halted: protocol frozen"
                      : txBusy && txAction === "open"
                        ? STAGE_LABELS[txStage]
                        : address
                          ? "Sign and open exit"
                          : "Connect wallet to sell"}
                  </span>
                </button>
                {txFeedback("open")}
              </div>
            </form>
          )}
        </div>

        <section
          id="app-panel"
          data-testid="app-auction-inspector"
          data-demo={isSimulated ? "simulated" : undefined}
          aria-label={mode === "open" ? "Preview" : "Selected order"}
          className="sl-card sl-enter scroll-mt-[var(--nav-space)] max-lg:order-2"
          style={after(540)}
        >
          {panel()}
        </section>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_390px]">
        <div data-reveal="card">
          <OracleHealthStrip
            oracleHealth={snapshot.oracleHealth}
            oracleErrorReason={snapshot.oracleErrorReason}
            oraclePrice={snapshot.oraclePrice}
            oracleConfig={snapshot.oracleConfig}
            nowSecs={nowSecs}
            simulated={isSimulated}
            waiting={waiting}
          />
        </div>
        <section
          data-testid="app-reserve-summary"
          data-demo={isSimulated ? "simulated" : undefined}
          data-reveal="card"
          aria-label="Reserves"
          className="sl-dark flex flex-col justify-between gap-6 rounded-[28px] p-5 sm:p-7"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="t-h3">Vault</h2>
            {!waiting && reserves.standing !== "verified" && (
              <StatusBadge variant={reserves.variant} label={reserves.label} onDark />
            )}
          </div>
          <div className="flex justify-between gap-4">
            <div>
              <p style={{ color: "var(--dark-muted)" }}>Holds</p>
              <p className="t-big" style={{ color: reserves.standing === "verified" ? undefined : "var(--status-frozen-on-dark)" }}>
                {waiting ? "…" : formatStroops(snapshot.protocolState.actualRwaBalance, 2)}
              </p>
            </div>
            <div className="text-right">
              <p style={{ color: "var(--dark-muted)" }}>Owes</p>
              <p className="t-big">{waiting ? "…" : formatStroops(snapshot.protocolState.recordedRwaBalance, 2)}</p>
            </div>
          </div>
          <Link href="/stats" className="inline-flex min-h-[44px] w-fit items-center underline underline-offset-[3px]">
            Check the reserves
          </Link>
        </section>
      </div>
    </div>
  );
}
