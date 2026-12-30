"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Check, CheckCircle2, Copy, ExternalLink, Loader2, ShieldAlert, Wallet } from "lucide-react";
import { DEMO_MODE, DEMO_TX_NOTICE, nowSecs as readClockSecs } from "@/demo/seed";
import { DEPLOYMENT, EXPLORER_BASE, readExitBoardSnapshot, type ExitBoardSnapshot } from "@/lib/stellar";
import { submitReconcileReserves, type TxLifecycleStage, type TxSubmissionReceipt } from "@/lib/stellar-tx";
import { formatStroops, truncateAddress } from "@/lib/format";
import { reserveStatus } from "@/lib/reserve";
import { useWallet } from "./WalletProvider";
import { StatusBadge } from "./StatusBadge";
import { OracleHealthStrip } from "./OracleHealthStrip";
import { Arrive, Details, FallbackBanner, FrozenBanner, PageHead, WAITING, after, muted } from "./PageParts";
import { TokenIcon, type AssetKey } from "./TokenIcon";

interface StatsClientProps {
  /** A finished reading, or none while `pending` is still out. */
  initialSnapshot?: ExitBoardSnapshot;
  pending?: Promise<ExitBoardSnapshot>;
}

type Contract = [name: string, asset: AssetKey, role: string, id: string];

const C = DEPLOYMENT.contracts;
const CONTRACT_GROUPS: Array<[string, Contract[]]> = [
  [
    "Sluice contracts",
    [
      ["Settlement", "sluice", "Holds the tokens, runs the auction and the lock", C.sluiceSettlement],
      ["Price adapter", "stellar", "Compares the two price sources", C.priceAdapter],
    ],
  ],
  [
    "Tokens and price feeds it uses",
    [
      ["mockUSDY", "usdy", "Test token the issuer can take back", C.mockUsdySac],
      ["USDC", "usdc", "Testnet USDC paid to sellers", C.usdcSac],
      ["Reflector", "reflector", "Main price source", C.reflectorOracle],
      ["Chainlink", "chainlink", "Second price source", C.chainlinkProxy],
    ],
  ],
];

const RECONCILE_STAGE_LABELS: Record<TxLifecycleStage, string> = {
  idle: "",
  simulating: "Simulating the check…",
  awaiting_signature: "Awaiting wallet signature…",
  submitting: "Submitting to Stellar Testnet…",
  confirmed: "Check confirmed on-chain",
  error: "Check failed",
};

export function StatsClient({ initialSnapshot, pending }: StatsClientProps) {
  const { address, connect, signTransaction } = useWallet();
  const [reading, setSnapshot] = useState<ExitBoardSnapshot | null>(initialSnapshot ?? null);
  const [nowSecs, setNowSecs] = useState<number>(initialSnapshot?.fetchedAt ?? 0);
  const [refreshing, setRefreshing] = useState(false);
  const waiting = reading === null;
  const snapshot = reading ?? WAITING;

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

  const handleArrive = (first: ExitBoardSnapshot) => {
    setSnapshot(first);
    setNowSecs(first.fetchedAt);
  };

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
      setReconcileError(err instanceof Error ? err.message : "Failed to submit reconcile_and_trip");
    }
  }, [address, connect, handleRefresh, signTransaction]);

  const isFrozen = snapshot.protocolState.status === "Frozen";
  const isSimulated = snapshot.dataSource === "simulated";
  const actual = BigInt(snapshot.protocolState.actualRwaBalance);
  const recorded = BigInt(snapshot.protocolState.recordedRwaBalance);
  const missing = recorded > actual ? recorded - actual : 0n;
  const reserves = reserveStatus(snapshot.protocolState);
  const safe = reserves.standing === "verified";
  const reconcileBusy =
    reconcileStage === "simulating" ||
    reconcileStage === "awaiting_signature" ||
    reconcileStage === "submitting";

  // Both bars are measured against the larger of the two figures.
  const top = actual > recorded ? actual : recorded;
  const width = (value: bigint) => `${top > 0n ? Number((value * 1000n) / top) / 10 : 0}%`;
  const bars = [
    ["Holds", actual, "var(--accent)"],
    ["Owes sellers", recorded, "var(--dark-ink)"],
  ] as const;

  return (
    <div className="sl-wrap pb-6">
      {pending && <Arrive pending={pending} onArrive={handleArrive} onFail={() => void handleRefresh()} />}
      <PageHead
        tag="Reserves"
        note="Read from Stellar Testnet"
        lines={["What the vault holds,", "and what it owes"]}
        lead="Every trade checks these two numbers. If the vault holds less, trading stops."
        retry={isSimulated}
        busy={refreshing || waiting}
        onRefresh={() => void handleRefresh()}
        badge={
          waiting ? (
            <span className="text-[14px]" style={muted}>Reading Stellar Testnet…</span>
          ) : (
            <StatusBadge testId="stats-protocol-status" simulated={isSimulated} variant={reserves.variant} label={reserves.label} />
          )
        }
      />
      {isFrozen && (
        <FrozenBanner
          action={
            <Link href="/judge" className="sluice-btn sl-btn sl-btn-primary">
              Recover in the live demo
            </Link>
          }
        >
          Recorded escrow deficit: <strong>{formatStroops(snapshot.protocolState.deficit, 4)} mockUSDY</strong>. Resume
          stays locked until reserves match what is owed.
        </FrozenBanner>
      )}
      {isSimulated && (
        <FallbackBanner reason={snapshot.fallbackReason} busy={refreshing} onRetry={() => void handleRefresh()} />
      )}

      <div className="mt-9 grid gap-4 lg:grid-cols-[1.6fr_1fr]">
        <section
          data-testid="stats-por-strip"
          data-demo={isSimulated ? "simulated" : undefined}
          aria-label="Proof of Reserves"
          className="sl-dark sl-enter rounded-[34px] p-5 sm:p-[34px]"
          style={after(460)}
        >
          {!waiting && !safe && (
            <p className="mb-6">
              <StatusBadge variant={reserves.variant} label={reserves.label} onDark />
            </p>
          )}
          {bars.map(([label, value, color], i) => (
            <div key={label} className={i ? "mt-8" : undefined}>
              <p className="flex items-end justify-between gap-3">
                <span className="text-[18px]" style={{ color: "var(--dark-muted)" }}>{label}</span>
                <span className="tabular-nums text-[44px] font-semibold leading-none tracking-[-0.03em] sm:text-[60px]">
                  {waiting ? "…" : formatStroops(value, 2)}
                </span>
              </p>
              <div className="mt-3 h-5 overflow-hidden rounded-full" style={{ background: "var(--dark-track)" }}>
                {!waiting && (
                  <div className="sl-grow h-full rounded-full" style={{ width: width(value), background: color, ...after(i * 150) }} />
                )}
              </div>
            </div>
          ))}
          <p className="mt-8 flex justify-between gap-3 border-t pt-5 text-[18px]" style={{ borderColor: "var(--dark-line)" }}>
            <span style={{ color: "var(--dark-muted)" }}>Missing</span>
            <strong className="tabular-nums" style={{ color: safe ? undefined : "var(--status-frozen-on-dark)" }}>
              {waiting ? "…" : formatStroops(missing, 2)} mockUSDY
            </strong>
          </p>
        </section>

        <section aria-label="Check it yourself" className="sl-card sl-enter flex flex-col" style={after(540)}>
          <h2 className="t-h3">Anyone can run the check</h2>
          <p className="mt-3 leading-[1.5]" style={muted}>
            One call compares both numbers on-chain. If tokens are missing, the contract freezes.
          </p>
          <div className="mt-auto pt-6">
            <button
              type="button"
              data-testid="stats-reconcile-btn"
              onClick={() => void handleReconcile()}
              disabled={waiting || reconcileBusy}
              className="sluice-btn sl-btn sl-btn-primary w-full"
            >
              {reconcileBusy ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : address ? (
                <ShieldAlert className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Wallet className="h-4 w-4" aria-hidden="true" />
              )}
              <span>
                {reconcileBusy
                  ? RECONCILE_STAGE_LABELS[reconcileStage]
                  : address
                    ? "Run the check"
                    : "Connect wallet to check"}
              </span>
            </button>
            {reconcileStage === "error" && reconcileError && (
              <p
                role="alert"
                className="mt-3 rounded-[14px] px-4 py-3 text-[14px] [overflow-wrap:anywhere]"
                style={{ backgroundColor: "var(--status-frozen-bg)", color: "var(--status-frozen)" }}
              >
                {reconcileError}
              </p>
            )}
            {reconcileReceipt && (
              <p
                role="status"
                className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-[14px] px-4 text-[14px] font-medium"
                style={{ backgroundColor: "var(--status-active-bg)", color: "var(--status-active)" }}
              >
                <span className="inline-flex min-h-[44px] items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  Check confirmed on ledger ({truncateAddress(reconcileReceipt.hash, 6, 5)})
                </span>
                <a
                  href={reconcileReceipt.explorerUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-[44px] items-center gap-1 underline underline-offset-2"
                >
                  View on Stellar Expert
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              </p>
            )}
            <Link href="/judge" className="sluice-btn sl-btn sl-btn-soft mt-2.5 w-full">
              See it lock in the live demo
            </Link>
            <Details>
              <p>
                The button calls <code className="font-mono text-[13px]">reconcile_and_trip()</code>, which needs no
                permission. It compares <code className="font-mono text-[13px]">actual_rwa_balance</code> with{" "}
                <code className="font-mono text-[13px]">recorded_rwa_balance</code>. Resuming uses{" "}
                <code className="font-mono text-[13px]">resume_after_reconciliation</code>.
              </p>
              {!waiting && (
                <p className="tabular-nums">
                  Contract status: {snapshot.protocolState.status}. Total orders: {snapshot.protocolState.orderCount}.{" "}
                  {snapshot.protocolState.allowlistEnabled ? "Buyer allowlist is on." : "Any buyer may fill."}
                </p>
              )}
            </Details>
          </div>
        </section>
      </div>

      <div className="mt-4" data-reveal="card">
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

      <div data-testid="stats-contract-table" className="mt-4">
        <div className="grid items-start gap-4 lg:grid-cols-2">
          {CONTRACT_GROUPS.map(([title, rows]) => (
            <section key={title} aria-label={title} className="sl-card" data-reveal="card">
              <h2 className="t-h3">{title}</h2>
              <ul className="sl-inner mt-5 !py-2">
                {rows.map(([name, asset, role, id]) => {
                  const copied = copiedId === id;
                  return (
                    <li
                      key={id}
                      className="flex flex-wrap items-center justify-between gap-x-3 py-3 [&+&]:border-t"
                      style={{ borderColor: "var(--line-subtle)" }}
                    >
                      <span className="flex min-w-0 flex-1 basis-[210px] items-center gap-3">
                        <TokenIcon asset={asset} size="lg" />
                        <span>
                          <strong className="block text-[16px] font-semibold">{name}</strong>
                          <span className="block text-[14px] leading-[1.35]" style={muted}>{role}</span>
                        </span>
                      </span>
                      <span className="flex items-center">
                        <button
                          type="button"
                          onClick={() => void handleCopy(id)}
                          className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-[12px] px-2 font-mono text-[13px]"
                        >
                          <span>{truncateAddress(id, 4, 4)}</span>
                          {/* Read after the address, which stays part of the button's name. */}
                          <span className="sr-only">
                            {copied ? "Copied" : "Copy"} {name} contract ID
                          </span>
                          {copied ? (
                            <Check className="h-4 w-4" aria-hidden="true" />
                          ) : (
                            <Copy className="h-4 w-4" aria-hidden="true" />
                          )}
                        </button>
                        <a
                          href={`${EXPLORER_BASE}/contract/${id}`}
                          target="_blank"
                          rel="noreferrer"
                          aria-label={`Open ${name} on Stellar Expert`}
                          className="grid h-11 w-11 place-items-center rounded-[12px]"
                        >
                          <ArrowUpRight className="h-5 w-5" aria-hidden="true" />
                        </a>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
        <p className="mt-3 text-[14px] [overflow-wrap:anywhere]" style={muted}>
          Verified on Testnet, listed in <code className="font-mono text-[13px]">deployments/testnet.json</code>. Deployed{" "}
          {DEPLOYMENT.deployedAt}.
        </p>
      </div>
    </div>
  );
}
