"use client";

import { useCallback, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Loader2,
  OctagonAlert,
  Play,
  RefreshCw,
} from "lucide-react";
import { DEMO_MODE, DEMO_REASON, SIMULATED_LABEL } from "@/demo/seed";
import {
  DEPLOYMENT,
  EXPLORER_BASE,
  readExitBoardSnapshot,
  type DataSourceLabel,
  type ExitBoardSnapshot,
  type ProtocolStatusLabel,
} from "@/lib/stellar";
import { formatStroops, truncateAddress } from "@/lib/format";
import { reserveStatus } from "@/lib/reserve";
import { StatusBadge } from "./StatusBadge";
import { TokenIcon, type AssetKey } from "./TokenIcon";

type JudgeScenario = "fill_exit" | "clawback" | "reconcile" | "resume";

interface JudgeStepResult {
  action: string;
  actor: string;
  detail: string;
  txHash: string | null;
  explorerUrl: string | null;
}

interface JudgeCompactState {
  status: ProtocolStatusLabel;
  actualRwaBalance: string;
  recordedRwaBalance: string;
  deficit: string;
  orderCount: number;
  openOrderIds: number[];
  oraclePrice: string | null;
}

/** What the page shows, and whether those values came from Testnet. */
interface JudgeShownState extends JudgeCompactState {
  dataSource: DataSourceLabel;
}

interface JudgeRunResult {
  mode: "live" | "simulated";
  scenario: JudgeScenario;
  beforeState: JudgeCompactState;
  afterState: JudgeCompactState;
  steps: JudgeStepResult[];
  durationMs: number;
  simulatedReason?: string;
}

interface StageSpec {
  id: JudgeScenario;
  index: string;
  asset: AssetKey;
  title: string;
  methodTag: string;
  subtitle: string;
  checklist: string[];
  verifiedSeedHash: string;
}

const STAGES: StageSpec[] = [
  {
    id: "fill_exit",
    index: "01",
    asset: "usdc",
    title: "Instant Exit",
    methodTag: "fill_exit()",
    subtitle:
      "1 atomic transaction: buyer sends USDC directly to seller while contract USDC balance stays $0.",
    checklist: [
      "Ensures an Open mockUSDY exit order exists (auto-seeds if needed)",
      "Pulls max_quote_amount, forwards exact USDC to seller & refunds surplus",
      "Transfers escrowed mockUSDY to LP in 1 block with $0 parked USDC",
    ],
    verifiedSeedHash: DEPLOYMENT.e2eVerification.txHashes.fillExit1,
  },
  {
    id: "clawback",
    index: "02",
    asset: "usdy",
    title: "Issuer Pulls Back Asset",
    methodTag: "SAC clawback",
    subtitle:
      "Simulates forced Layer-1 removal of 2.0000 mockUSDY directly from the contract vault.",
    checklist: [
      "Ensures vault holds >= 2.0000 mockUSDY owed to sellers",
      "Issuer invokes SAC clawback(from: settlement, amount: 2 mockUSDY)",
      "Creates live Actual Vault Balance < Owed to Sellers without calling contract",
    ],
    verifiedSeedHash: DEPLOYMENT.e2eVerification.txHashes.sacClawback,
  },
  {
    id: "reconcile",
    index: "03",
    asset: "sluice",
    title: "Auto-Freeze Safety Lock",
    methodTag: "reconcile_and_trip()",
    subtitle:
      "Locks the protocol in 1 block and proves new exits are rejected with ProtocolFrozen (#2).",
    checklist: [
      "Any account calls permissionless reconcile_and_trip() on-chain",
      "Protocol freezes immediately and records exact mockUSDY deficit",
      "RED control confirms new open_exit() is rejected with ProtocolFrozen (#2)",
    ],
    verifiedSeedHash: DEPLOYMENT.e2eVerification.txHashes.reconcileAndTrip,
  },
  {
    id: "resume",
    index: "04",
    asset: "stellar",
    title: "Cover Deficit & Reopen",
    methodTag: "resume_after_reconciliation()",
    subtitle:
      "Protocol can only reopen after Actual Vault Balance returns to 100% of Owed to Sellers.",
    checklist: [
      "Computes exact on-chain shortfall (Owed to Sellers − Actual Vault Balance)",
      "Issuer replenishes deficit via SAC mint to sluice-settlement vault",
      "Admin calls resume_after_reconciliation() → Active (deficit == 0)",
    ],
    verifiedSeedHash: DEPLOYMENT.e2eVerification.txHashes.resumeAfterReconciliation,
  },
];

function snapshotToCompact(snap: ExitBoardSnapshot): JudgeShownState {
  return {
    dataSource: snap.dataSource,
    status: snap.protocolState.status,
    actualRwaBalance: snap.protocolState.actualRwaBalance,
    recordedRwaBalance: snap.protocolState.recordedRwaBalance,
    deficit: snap.protocolState.deficit,
    orderCount: snap.protocolState.orderCount,
    openOrderIds: snap.orders
      .filter((o) => o.status === "Open")
      .map((o) => o.orderId),
    oraclePrice: snap.oraclePrice?.price ?? null,
  };
}

function buildSimulatedFallback(
  stage: StageSpec,
  current: JudgeCompactState,
  reason: string,
): JudgeRunResult {
  // Each stage starts from what is on screen and changes it as the contract would: the clawback
  // takes 2 mockUSDY, only a short vault freezes, and resume mints the shortfall before reopening.
  const after: JudgeCompactState = { ...current };
  const owed = BigInt(current.recordedRwaBalance);
  let vault = BigInt(current.actualRwaBalance);
  if (stage.id === "clawback") {
    vault = vault >= 20_000_000n ? vault - 20_000_000n : 0n;
  } else if (stage.id === "resume" && vault < owed) {
    vault = owed;
  }
  const deficit = owed > vault ? owed - vault : 0n;
  if (stage.id === "reconcile" && deficit > 0n) after.status = "Frozen";
  if (stage.id === "resume") after.status = "Active";
  after.actualRwaBalance = vault.toString();
  after.deficit = deficit.toString();

  return {
    mode: "simulated",
    scenario: stage.id,
    beforeState: current,
    afterState: after,
    steps: [
      {
        action: `${stage.title} (Verified Testnet Reference)`,
        actor: "deployments/testnet.json",
        detail: DEMO_MODE
          ? "Demo mode sends no transaction; showing the verified on-chain Testnet proof hash."
          : "Server-side JUDGE_* Testnet keys are unavailable in this runtime; showing the verified on-chain Testnet proof hash.",
        txHash: stage.verifiedSeedHash,
        explorerUrl: `${EXPLORER_BASE}/tx/${stage.verifiedSeedHash}`,
      },
    ],
    durationMs: 0,
    simulatedReason: reason,
  };
}

interface JudgeTourClientProps {
  initialSnapshot: ExitBoardSnapshot;
}

export function JudgeTourClient({ initialSnapshot }: JudgeTourClientProps) {
  const [shownState, setShownState] = useState<JudgeShownState>(() =>
    snapshotToCompact(initialSnapshot),
  );
  const [selectedStage, setSelectedStage] = useState<JudgeScenario>("fill_exit");
  const [runningStage, setRunningStage] = useState<JudgeScenario | null>(null);
  const [results, setResults] = useState<Partial<Record<JudgeScenario, JudgeRunResult>>>({});
  const [runError, setRunError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [copiedHash, setCopiedHash] = useState<string | null>(null);

  const completedCount = Object.keys(results).length;
  const progressPct = (completedCount / STAGES.length) * 100;
  const isBusy = runningStage !== null;

  const handleRefreshState = useCallback(async () => {
    setRefreshing(true);
    try {
      const snap = await readExitBoardSnapshot(6500);
      setShownState(snapshotToCompact(snap));
    } finally {
      setRefreshing(false);
    }
  }, []);

  const handleCopyHash = useCallback(async (hash: string) => {
    try {
      await navigator.clipboard.writeText(hash);
      setCopiedHash(hash);
      setTimeout(() => {
        setCopiedHash((prev) => (prev === hash ? null : prev));
      }, 1800);
    } catch {
      // Clipboard unavailable
    }
  }, []);

  const handleRunStage = useCallback(
    async (stage: StageSpec) => {
      if (runningStage !== null) return;
      setSelectedStage(stage.id);
      setRunError(null);
      const showSimulated = (reason: string) => {
        const simResult = buildSimulatedFallback(stage, shownState, reason);
        setResults((prev) => ({ ...prev, [stage.id]: simResult }));
        setShownState({ ...simResult.afterState, dataSource: "simulated" });
      };
      if (DEMO_MODE) {
        showSimulated(DEMO_REASON);
        return;
      }
      setRunningStage(stage.id);

      try {
        const res = await fetch("/api/judge/run", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ scenario: stage.id }),
        });

        const payload = (await res.json()) as {
          ok: boolean;
          mode?: "live";
          fallbackAllowed?: boolean;
          beforeState?: JudgeCompactState;
          afterState?: JudgeCompactState;
          steps?: JudgeStepResult[];
          durationMs?: number;
          error?: string;
        };

        if (res.ok && payload.ok && payload.beforeState && payload.afterState) {
          const result: JudgeRunResult = {
            mode: "live",
            scenario: stage.id,
            beforeState: payload.beforeState,
            afterState: payload.afterState,
            steps: payload.steps ?? [],
            durationMs: payload.durationMs ?? 0,
          };
          setResults((prev) => ({ ...prev, [stage.id]: result }));
          setShownState({ ...payload.afterState, dataSource: "live" });
          return;
        }

        if (payload.fallbackAllowed) {
          showSimulated(payload.error ?? "Server-side JUDGE_* credentials not configured");
          return;
        }

        setRunError(payload.error ?? `Stage ${stage.index} failed with HTTP ${res.status}`);
      } catch (err) {
        showSimulated(err instanceof Error ? err.message : "Network timeout");
      } finally {
        setRunningStage(null);
      }
    },
    [shownState, runningStage],
  );

  const activeStageSpec =
    STAGES.find((s) => s.id === selectedStage) ?? STAGES[0];
  const activeResult = results[selectedStage];
  const isFrozen = shownState.status === "Frozen";
  const reserves = reserveStatus(shownState);
  const isSimulated = shownState.dataSource === "simulated";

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
                {isSimulated ? `${SIMULATED_LABEL} deficit:` : "On-chain deficit:"}{" "}
                <strong>{formatStroops(shownState.deficit, 4)} mockUSDY</strong>. Run Stage{" "}
                <strong>04</strong> below to replenish reserves and restore Active status.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 pt-2">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="sluice-tick" aria-hidden="true" />
            <span className="sluice-eyebrow">One-Click Live Testnet Tour · Zero Wallet Required</span>
          </div>
          <h1 className="mt-2.5 text-[clamp(1.75rem,3vw,2.5rem)] leading-[1.08] tracking-[-0.025em]">
            <span className="font-light" style={{ color: "var(--ink-dim)" }}>
              Verify every contract invariant.{" "}
            </span>
            <span className="font-medium" style={{ color: "var(--ink)" }}>
              4 live Soroban Testnet stages.
            </span>
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <StatusBadge
            testId="judge-protocol-status"
            simulated={isSimulated}
            variant={reserves.variant}
            label={reserves.label}
          />
          {isSimulated && <StatusBadge variant="degraded" label={SIMULATED_LABEL} />}
          <button
            type="button"
            onClick={() => void handleRefreshState()}
            hidden={DEMO_MODE}
            disabled={refreshing || isBusy}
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
            <span>{refreshing ? "Syncing…" : "Sync Live State"}</span>
          </button>
        </div>
      </div>

      {/* Tour 2px Terracotta Progress Strip */}
      <div
        className="rounded-[12px] p-4 sm:px-5"
        style={{
          backgroundColor: "var(--surface)",
          border: "1px solid var(--line)",
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] mb-2">
          <span className="sluice-eyebrow">Live Tour Verification Progress</span>
          <span className="tabular-nums font-medium" style={{ color: "var(--ink)" }}>
            {completedCount} / {STAGES.length} stages executed this session
          </span>
        </div>
        <div
          className="h-[2px] w-full overflow-hidden rounded-full"
          style={{ backgroundColor: "var(--line-subtle)" }}
        >
          <div
            className="sluice-progress-fill h-full"
            style={{
              width: `${progressPct}%`,
              backgroundColor: "var(--accent)",
            }}
          />
        </div>
      </div>

      {/* Interactive 2-Column Stage-and-Preview Split */}
      <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
        {/* Left Column: 01-04 Stages */}
        <section className="w-full lg:w-[440px] shrink-0 space-y-3">
          {STAGES.map((stage) => {
            const isSelected = selectedStage === stage.id;
            const isRunning = runningStage === stage.id;
            const stageResult = results[stage.id];

            return (
              <div
                key={stage.id}
                data-testid={`judge-stage-${stage.index}`}
                onClick={() => setSelectedStage(stage.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setSelectedStage(stage.id);
                  }
                }}
                className="sluice-btn rounded-[12px] p-4 sm:p-5 cursor-pointer space-y-3"
                style={{
                  backgroundColor: "var(--surface)",
                  border: isSelected
                    ? "1px solid var(--accent)"
                    : "1px solid var(--line)",
                  boxShadow: isSelected ? "var(--shadow-deep)" : "none",
                }}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span
                      className="tabular-nums inline-flex h-6 min-w-[26px] items-center justify-center rounded-[3px] px-1.5 text-[12px] font-semibold shrink-0"
                      style={{
                        backgroundColor: "var(--accent-text)",
                        color: "var(--accent-ink)",
                      }}
                    >
                      {stage.index}
                    </span>
                    <TokenIcon asset={stage.asset} size="sm" />
                    <div>
                      <h2
                        className="text-[16px] font-medium leading-[1.2] tracking-[-0.015em]"
                        style={{ color: "var(--ink)" }}
                      >
                        {stage.title}
                      </h2>
                      <p className="font-mono text-[11px] mt-0.5" style={{ color: "var(--ink-dim)" }}>
                        {stage.methodTag}
                      </p>
                    </div>
                  </div>

                  {stageResult && (
                    <StatusBadge
                      variant={stageResult.mode === "live" ? "active" : "degraded"}
                      label={stageResult.mode === "live" ? "Verified Live" : "Simulated"}
                    />
                  )}
                </div>

                <p className="text-[13px] leading-[1.55]" style={{ color: "var(--ink-secondary)" }}>
                  {stage.subtitle}
                </p>

                <ul className="space-y-1.5">
                  {stage.checklist.map((item) => (
                    <li
                      key={item}
                      className="flex items-start gap-2.5 text-[12px] leading-[1.45]"
                      style={{ color: "var(--ink-dim)" }}
                    >
                      <span
                        className="mt-[7px] inline-block h-[1px] w-[14px] shrink-0"
                        style={{ backgroundColor: "var(--accent)" }}
                        aria-hidden="true"
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>

                <div className="pt-1">
                  <button
                    type="button"
                    data-testid={`judge-run-btn-${stage.index}`}
                    disabled={isBusy}
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleRunStage(stage);
                    }}
                    className="sluice-btn inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full px-4 text-[13px] font-medium cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                    style={{
                      backgroundColor: "var(--action-bg)",
                      color: "var(--action-ink)",
                    }}
                  >
                    {isRunning ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Play className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>
                      {DEMO_MODE
                        ? `Show Stage ${stage.index} (Simulated)`
                        : isRunning
                          ? `Executing Stage ${stage.index} on Testnet…`
                          : stageResult
                            ? `Re-run Stage ${stage.index} on Testnet`
                            : "Run on Testnet"}
                    </span>
                  </button>
                </div>
              </div>
            );
          })}
        </section>

        {/* Right Column: Sticky Live Execution Inspector */}
        <section
          aria-label="Live Execution Inspector"
          className="w-full flex-1 lg:sticky lg:top-[88px] lg:self-start"
        >
          <div
            key={`${selectedStage}-${activeResult?.steps.length ?? 0}`}
            className="sluice-wipe rounded-[14px] p-5 sm:p-7 space-y-5"
            style={{
              backgroundColor: "var(--surface)",
              border: "1px solid var(--line-strong)",
              boxShadow: "var(--shadow-deep)",
            }}
          >
            {/* Inspector Header */}
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="sluice-eyebrow">Live Execution Inspector</span>
                  <span
                    className="tabular-nums rounded-[3px] px-1.5 py-0.5 text-[11px] font-semibold"
                    style={{
                      backgroundColor: "var(--accent-text)",
                      color: "var(--accent-ink)",
                    }}
                  >
                    STAGE {activeStageSpec.index}
                  </span>
                </div>
                <h2
                  className="mt-1.5 inline-flex flex-wrap items-center gap-2 text-[clamp(1.25rem,2vw,1.625rem)] font-medium leading-[1.15] tracking-[-0.02em]"
                  style={{ color: "var(--ink)" }}
                >
                  <TokenIcon asset={activeStageSpec.asset} size="md" />
                  <span>{activeStageSpec.title}</span>
                  <span
                    className="font-mono text-[13px] font-normal"
                    style={{ color: "var(--ink-dim)" }}
                  >
                    ({activeStageSpec.methodTag})
                  </span>
                </h2>
              </div>

              {activeResult && (
                <StatusBadge
                  variant={activeResult.mode === "live" ? "active" : "degraded"}
                  label={
                    activeResult.mode === "live"
                      ? `Live Testnet · ${(activeResult.durationMs / 1000).toFixed(1)}s`
                      : "Simulated / Verified Seed"
                  }
                />
              )}
            </div>

            {/* Live On-Chain Snapshot Bar */}
            {isSimulated && (
              <div data-testid="judge-state-source">
                <StatusBadge variant="degraded" label={SIMULATED_LABEL} />
              </div>
            )}
            <div
              data-testid="judge-state-bar"
              data-demo={isSimulated ? "simulated" : undefined}
              className="grid grid-cols-2 sm:grid-cols-4 gap-2.5"
            >
              <div
                className="rounded-[10px] p-3"
                style={{
                  backgroundColor: "var(--canvas)",
                  border: "1px solid var(--line)",
                }}
              >
                <p className="sluice-eyebrow">Status</p>
                <p
                  className="mt-1 text-[15px] font-medium"
                  style={{ color: reserves.color }}
                >
                  {shownState.status}
                </p>
              </div>
              <div
                className="rounded-[10px] p-3"
                style={{
                  backgroundColor: "var(--canvas)",
                  border: "1px solid var(--line)",
                }}
              >
                <p className="sluice-eyebrow">Actual Vault</p>
                <p className="tabular-nums mt-1 text-[15px] font-medium" style={{ color: "var(--ink)" }}>
                  {formatStroops(shownState.actualRwaBalance, 2)}
                </p>
                <p className="font-mono text-[10px]" style={{ color: "var(--ink-dim)" }}>
                  actual_rwa_balance
                </p>
              </div>
              <div
                className="rounded-[10px] p-3"
                style={{
                  backgroundColor: "var(--canvas)",
                  border: "1px solid var(--line)",
                }}
              >
                <p className="sluice-eyebrow">Owed to Sellers</p>
                <p className="tabular-nums mt-1 text-[15px] font-medium" style={{ color: "var(--ink)" }}>
                  {formatStroops(shownState.recordedRwaBalance, 2)}
                </p>
                <p className="font-mono text-[10px]" style={{ color: "var(--ink-dim)" }}>
                  recorded_rwa_balance
                </p>
              </div>
              <div
                className="rounded-[10px] p-3"
                style={{
                  backgroundColor: "var(--canvas)",
                  border: "1px solid var(--line)",
                }}
              >
                <p className="sluice-eyebrow">Deficit</p>
                <p
                  className="tabular-nums mt-1 text-[15px] font-medium"
                  style={{
                    color:
                      BigInt(shownState.deficit) > 0n
                        ? "var(--status-frozen)"
                        : "var(--ink)",
                  }}
                >
                  {formatStroops(shownState.deficit, 2)}
                </p>
              </div>
            </div>

            {runError && (
              <div
                role="alert"
                className="rounded-[10px] p-3.5 text-[13px] flex items-start gap-2.5"
                style={{
                  backgroundColor: "var(--status-frozen-bg)",
                  color: "var(--status-frozen)",
                  border: "1px solid var(--status-frozen-border)",
                }}
              >
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{runError}</span>
              </div>
            )}

            {activeResult ? (
              <div
                data-testid="judge-result"
                data-demo={activeResult.mode === "simulated" ? "simulated" : undefined}
                className="space-y-4"
              >
                {activeResult.mode === "simulated" && (
                  <div
                    className="rounded-[10px] p-3.5 text-[12px]"
                    style={{
                      backgroundColor: "var(--status-degraded-bg)",
                      color: "var(--status-degraded)",
                      border: "1px solid var(--status-degraded-border)",
                    }}
                  >
                    <strong>{SIMULATED_LABEL}:</strong> {activeResult.simulatedReason}
                  </div>
                )}

                {/* Before / After State Diff */}
                <div
                  className="rounded-[10px] overflow-hidden"
                  style={{
                    backgroundColor: "var(--canvas)",
                    border: "1px solid var(--line)",
                  }}
                >
                  <div
                    className="px-3.5 py-2.5"
                    style={{ borderBottom: "1px solid var(--line)" }}
                  >
                    <span className="sluice-eyebrow">On-Chain State Diff (Before → After)</span>
                  </div>
                  <div className="divide-y" style={{ borderColor: "var(--line-subtle)" }}>
                    <div className="flex items-center justify-between px-3.5 py-2.5 text-[13px]">
                      <span style={{ color: "var(--ink-dim)" }}>Protocol Status</span>
                      <span className="tabular-nums font-medium" style={{ color: "var(--ink)" }}>
                        {activeResult.beforeState.status} &rarr; {activeResult.afterState.status}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-[13px]">
                      <div>
                        <span style={{ color: "var(--ink-dim)" }}>Actual Vault Balance</span>
                        <span className="block font-mono text-[10.5px]" style={{ color: "var(--ink-dim)" }}>
                          actual_rwa_balance
                        </span>
                      </div>
                      <span className="tabular-nums font-medium text-right" style={{ color: "var(--ink)" }}>
                        {formatStroops(activeResult.beforeState.actualRwaBalance, 4)} &rarr;{" "}
                        {formatStroops(activeResult.afterState.actualRwaBalance, 4)} mockUSDY
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-[13px]">
                      <div>
                        <span style={{ color: "var(--ink-dim)" }}>Owed to Sellers</span>
                        <span className="block font-mono text-[10.5px]" style={{ color: "var(--ink-dim)" }}>
                          recorded_rwa_balance
                        </span>
                      </div>
                      <span className="tabular-nums font-medium text-right" style={{ color: "var(--ink)" }}>
                        {formatStroops(activeResult.beforeState.recordedRwaBalance, 4)} &rarr;{" "}
                        {formatStroops(activeResult.afterState.recordedRwaBalance, 4)} mockUSDY
                      </span>
                    </div>
                    <div className="flex items-center justify-between px-3.5 py-2.5 text-[13px]">
                      <span style={{ color: "var(--ink-dim)" }}>Recorded Deficit</span>
                      <span
                        className="tabular-nums font-medium"
                        style={{ color: reserveStatus(activeResult.afterState).color }}
                      >
                        {formatStroops(activeResult.beforeState.deficit, 4)} &rarr;{" "}
                        {formatStroops(activeResult.afterState.deficit, 4)} mockUSDY
                      </span>
                    </div>
                  </div>
                </div>

                {/* Executed Steps + Transaction Hashes */}
                <div className="space-y-2.5">
                  <p className="sluice-eyebrow">Executed On-Chain Transactions</p>
                  {activeResult.steps.map((step, idx) => (
                    <div
                      key={`${step.action}-${idx}`}
                      className="rounded-[10px] p-3.5 space-y-2"
                      style={{
                        backgroundColor: "var(--canvas)",
                        border: "1px solid var(--line)",
                      }}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span
                          className="inline-flex items-center gap-1.5 text-[13px] font-medium"
                          style={{ color: "var(--ink)" }}
                        >
                          <CheckCircle2
                            className="h-4 w-4 shrink-0"
                            style={{ color: "var(--status-active)" }}
                            aria-hidden="true"
                          />
                          {step.action}
                        </span>
                        <span
                          className="font-mono text-[11px] rounded-[4px] px-2 py-0.5"
                          style={{
                            backgroundColor: "var(--surface)",
                            color: "var(--ink-dim)",
                            border: "1px solid var(--line)",
                          }}
                        >
                          {step.actor}
                        </span>
                      </div>

                      <p className="text-[12.5px] leading-[1.5]" style={{ color: "var(--ink-secondary)" }}>
                        {step.detail}
                      </p>

                      {step.txHash && step.explorerUrl && (
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <code
                            className="font-mono text-[12px]"
                            style={{ color: "var(--ink)" }}
                          >
                            tx: {truncateAddress(step.txHash, 10, 8)}
                          </code>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => void handleCopyHash(step.txHash!)}
                              className="sluice-btn inline-flex min-h-[30px] items-center gap-1 rounded-full px-2.5 text-[11px] font-medium cursor-pointer"
                              style={{
                                backgroundColor: "var(--surface)",
                                color:
                                  copiedHash === step.txHash
                                    ? "var(--status-active)"
                                    : "var(--ink)",
                                border: "1px solid var(--line-strong)",
                              }}
                            >
                              {copiedHash === step.txHash ? (
                                <Check className="h-3 w-3" aria-hidden="true" />
                              ) : (
                                <Copy className="h-3 w-3" aria-hidden="true" />
                              )}
                              <span>{copiedHash === step.txHash ? "Copied" : "Copy"}</span>
                            </button>
                            <a
                              data-testid="judge-inspector-tx-link"
                              href={step.explorerUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="sluice-btn inline-flex min-h-[30px] items-center gap-1 rounded-full px-2.5 text-[11px] font-medium"
                              style={{
                                backgroundColor: "var(--surface)",
                                color: "var(--accent-text)",
                                border: "1px solid var(--status-auction-border)",
                              }}
                            >
                              <span>Stellar Expert</span>
                              <ExternalLink className="h-3 w-3" aria-hidden="true" />
                            </a>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div
                className="rounded-[12px] p-5 space-y-3"
                style={{
                  backgroundColor: "var(--surface-subtle)",
                  border: "1px solid var(--line)",
                }}
              >
                <p className="text-[14px] font-medium" style={{ color: "var(--ink)" }}>
                  {DEMO_MODE
                    ? `Demo Mode — Simulated: Stage ${activeStageSpec.index}`
                    : `Ready to execute Stage ${activeStageSpec.index} on Stellar Testnet`}
                </p>
                <p className="text-[13px] leading-[1.6]" style={{ color: "var(--ink-secondary)" }}>
                  {DEMO_MODE ? (
                    "Show this stage to see its simulated state change and the verified Testnet transaction. Nothing is sent."
                  ) : (
                    <>
                      Click <strong>Run on Testnet</strong> on Stage {activeStageSpec.index} to
                      submit real Soroban Protocol 30 transactions using Sluice&apos;s server-side
                      Testnet accounts (zero wallet installation needed). Each stage is state-aware
                      and self-healing.
                    </>
                  )}
                </p>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
