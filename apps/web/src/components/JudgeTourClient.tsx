"use client";

import Link from "next/link";
import { useCallback, useState, type CSSProperties } from "react";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  Loader2,
  OctagonAlert,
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
import { Lines } from "./Lines";
import { Arrive, WAITING } from "./PageParts";
import { StatusBadge } from "./StatusBadge";

type JudgeScenario = "fill_exit" | "clawback" | "reconcile" | "resume";

/** Delay of an element that enters as the page opens. */
const after = (ms: number) => ({ "--d": `${ms}ms` }) as CSSProperties;

/** A full bar slid out to the left, so that it moves by transform and keeps its round end. */
const filled = (pct: number) => `translateX(${pct - 100}%)`;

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
  /** The stage that produced these values; unset after a read of the chain. */
  fromStage?: JudgeScenario;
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
  title: string;
  short: string;
  /** Label of the button that moves on to this stage. */
  nextLabel: string;
  methodTag: string;
  subtitle: string;
  checklist: string[];
  verifiedSeedHash: string;
}

const STAGES: StageSpec[] = [
  {
    id: "fill_exit",
    index: "01",
    title: "Instant exit",
    short: "Buyer pays, seller gets USDC",
    nextLabel: "",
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
    title: "Issuer pulls back",
    short: "2.00 mockUSDY leaves the vault",
    nextLabel: "Next: issuer pulls back",
    methodTag: "SAC clawback",
    subtitle:
      "Forces Layer-1 removal of 2.0000 mockUSDY directly from the contract vault.",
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
    title: "Safety lock",
    short: "Anyone freezes the protocol",
    nextLabel: "Next: lock the vault",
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
    title: "Cover and reopen",
    short: "Only at 100% of what is owed",
    nextLabel: "Next: cover and reopen",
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

/** What is owed and not in the vault. */
function shortfall({ recordedRwaBalance, actualRwaBalance }: JudgeCompactState): bigint {
  const gap = BigInt(recordedRwaBalance) - BigInt(actualRwaBalance);
  return gap > 0n ? gap : 0n;
}

/**
 * What the issuer removed in stage 02. The server may open an order or reopen a frozen protocol
 * first, so this is how much the shortfall grew, not how the vault changed over the whole stage.
 * A reopened protocol had its shortfall covered before the clawback.
 */
function takenByIssuer({ beforeState, afterState }: JudgeRunResult): bigint {
  const reopened = beforeState.status === "Frozen" && afterState.status === "Active";
  const taken = shortfall(afterState) - (reopened ? 0n : shortfall(beforeState));
  return taken > 0n ? taken : 0n;
}

/** The vault figure a stage started from, shown to the left of the one it left. */
function vaultStart(result: JudgeRunResult): string {
  if (result.scenario !== "clawback") return result.beforeState.actualRwaBalance;
  return (BigInt(result.afterState.actualRwaBalance) + takenByIssuer(result)).toString();
}

/** One plain sentence about what the stage did, from its own before and after values. */
function explain(result: JudgeRunResult, lockPending: boolean): string {
  const { scenario, afterState } = result;
  if (scenario === "fill_exit") {
    return "The buyer pays USDC straight to the seller and receives the escrowed mockUSDY in one transaction.";
  }
  if (scenario === "clawback") {
    return `The issuer took ${formatStroops(takenByIssuer(result), 2)} mockUSDY straight from the vault. The contract was not called, so the protocol still said ${afterState.status}.${
      lockPending && afterState.status === "Active" ? " The next stage locks it." : ""
    }`;
  }
  if (scenario === "reconcile") {
    return afterState.status === "Frozen"
      ? "The protocol is Frozen. New exits are rejected with ProtocolFrozen (#2)."
      : "Nothing is missing, so the protocol stays Active.";
  }
  return afterState.status === "Active" && BigInt(afterState.deficit) === 0n
    ? "The vault holds what it owes again and the protocol is Active."
    : `The protocol is ${afterState.status}.`;
}

interface JudgeTourClientProps {
  /** A finished reading, or none while `pending` is still out. */
  initialSnapshot?: ExitBoardSnapshot;
  pending?: Promise<ExitBoardSnapshot>;
}

export function JudgeTourClient({ initialSnapshot, pending }: JudgeTourClientProps) {
  const [reading, setShownState] = useState<JudgeShownState | null>(() =>
    initialSnapshot ? snapshotToCompact(initialSnapshot) : null,
  );
  // Until the first reading arrives, nothing below shows a figure or runs a stage.
  const waiting = reading === null;
  const shownState = reading ?? snapshotToCompact(WAITING);
  const [selectedStage, setSelectedStage] = useState<JudgeScenario>("fill_exit");
  const [runningStage, setRunningStage] = useState<JudgeScenario | null>(null);
  const [results, setResults] = useState<Partial<Record<JudgeScenario, JudgeRunResult>>>({});
  const [runErrors, setRunErrors] = useState<Partial<Record<JudgeScenario, string>>>({});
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
      setRunErrors((prev) => ({ ...prev, [stage.id]: undefined }));
      const showSimulated = (reason: string) => {
        const simResult = buildSimulatedFallback(stage, shownState, reason);
        setResults((prev) => ({ ...prev, [stage.id]: simResult }));
        setShownState({ ...simResult.afterState, dataSource: "simulated", fromStage: stage.id });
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
          setShownState({ ...payload.afterState, dataSource: "live", fromStage: stage.id });
          return;
        }

        if (payload.fallbackAllowed) {
          showSimulated(payload.error ?? "Server-side JUDGE_* credentials not configured");
          return;
        }

        const failure = payload.error ?? `Stage ${stage.index} failed with HTTP ${res.status}`;
        setRunErrors((prev) => ({ ...prev, [stage.id]: failure }));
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
  const runError = runErrors[selectedStage];
  // The stage the spinner belongs to, which need not be the one on screen.
  const runningSpec = STAGES.find((s) => s.id === runningStage);
  const isFrozen = shownState.status === "Frozen";
  const reserves = reserveStatus(shownState);
  const isSimulated = shownState.dataSource === "simulated";

  // One primary button: it runs the selected stage, and once that has a result, the next one.
  const nextStage = STAGES[STAGES.indexOf(activeStageSpec) + 1];
  const primaryStage = activeResult && !isBusy ? nextStage : activeStageSpec;

  const owed = BigInt(shownState.recordedRwaBalance);
  const vault = BigInt(shownState.actualRwaBalance);
  const deficit = BigInt(shownState.deficit);
  const heldPct = owed > 0n ? Math.min(100, Number((vault * 1000n) / owed) / 10) : 100;
  // "10.00 → 8.00" only while the value on screen is the one the selected stage left.
  const started =
    activeResult && shownState.fromStage === selectedStage ? vaultStart(activeResult) : null;
  const vaultBefore = started !== activeResult?.afterState.actualRwaBalance ? started : null;

  const diffRows = activeResult
    ? [
        {
          label: "Protocol Status",
          field: "status",
          value: `${activeResult.beforeState.status} → ${activeResult.afterState.status}`,
        },
        ...(
          [
            ["Actual Vault Balance", "actual_rwa_balance", "actualRwaBalance"],
            ["Owed to Sellers", "recorded_rwa_balance", "recordedRwaBalance"],
            ["Recorded Deficit", "deficit", "deficit"],
          ] as const
        ).map(([label, field, key]) => ({
          label,
          field,
          value: `${formatStroops(activeResult.beforeState[key], 4)} → ${formatStroops(activeResult.afterState[key], 4)} mockUSDY`,
        })),
      ]
    : [];

  const details = (
    <details className="group mt-3">
      <summary className="flex min-h-[44px] w-fit cursor-pointer list-none items-center gap-2 rounded-[12px] text-[15px] font-medium [&::-webkit-details-marker]:hidden">
        Technical details
        <ChevronDown className="h-4 w-4 shrink-0 transition-transform duration-200 group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="sl-inner space-y-4 text-[14px]">
        <ul className="list-disc space-y-1 pl-5" style={{ color: "var(--ink-secondary)" }}>
          {activeStageSpec.checklist.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
        {activeResult && (
          <>
            {activeResult.mode === "simulated" && (
              <p style={{ color: "var(--status-degraded)" }}>
                <strong>{SIMULATED_LABEL}:</strong> {activeResult.simulatedReason}
              </p>
            )}
            <div>
              <p className="font-medium">On-Chain State Diff (Before → After)</p>
              {diffRows.map((row) => (
                <p
                  key={row.field}
                  className="tabular-nums flex flex-wrap justify-between gap-x-3 border-b py-1.5"
                  style={{ borderColor: "var(--line-subtle)" }}
                >
                  <span style={{ color: "var(--ink-secondary)" }}>
                    {row.label} <code className="font-mono text-[11px]">{row.field}</code>
                  </span>
                  <span className="font-medium">{row.value}</span>
                </p>
              ))}
            </div>
            {activeResult.steps.map((step, idx) => (
              <p key={`${step.action}-${idx}`} className="[overflow-wrap:anywhere]" style={{ color: "var(--ink-secondary)" }}>
                <strong style={{ color: "var(--ink)" }}>{step.actor}:</strong> {step.detail}
              </p>
            ))}
          </>
        )}
      </div>
    </details>
  );

  return (
    <div className="sl-wrap pb-4" data-lively>
      {pending && (
        // A reading asked for in the meantime is newer than the one the page was opened with.
        <Arrive
          pending={pending}
          onArrive={(first) => setShownState((now) => now ?? snapshotToCompact(first))}
          onFail={() => void handleRefreshState()}
        />
      )}
      <div className="pt-6 text-center">
        <p className="sl-tag sl-enter" style={after(100)}>
          <span>Live demo</span>
          <span>No wallet needed</span>
        </p>
        <h1 className="sl-enter-lines mt-[18px] text-[42px] font-semibold leading-[1] tracking-[-0.04em] sm:text-[56px] lg:text-[68px]">
          <Lines lines={["Break the vault.", <span key="accent" className="t-accent">Watch it lock.</span>]} delays={[150, 270]} />
        </h1>
        <p className="t-lead sl-enter mt-3.5" style={after(420)}>
          Four stages on Stellar Testnet.{DEMO_MODE ? "" : " Each one is a real transaction."}
        </p>
      </div>

      {/* Global Frozen Banner */}
      {isFrozen && (
        <div
          data-testid="banner-protocol-frozen"
          role="alert"
          className="mt-6 flex items-start gap-3 rounded-[18px] px-4 py-3.5 sm:px-5"
          style={{ backgroundColor: "var(--status-frozen-bg)", color: "var(--status-frozen)" }}
        >
          <OctagonAlert className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <div>
            <p className="text-[15px] font-medium">Protocol Frozen — Clawback Deficit Detected</p>
            <p className="tabular-nums mt-0.5 text-[14px]">
              {isSimulated ? `${SIMULATED_LABEL} deficit:` : "On-chain deficit:"}{" "}
              <strong>{formatStroops(shownState.deficit, 4)} mockUSDY</strong>. Run Stage{" "}
              <strong>04</strong> below to replenish reserves and restore Active status.
            </p>
          </div>
        </div>
      )}

      <div className="mt-7 grid items-start gap-5 lg:mt-11 lg:grid-cols-[330px_minmax(0,1fr)]">
        {/* Left: the four stages */}
        <div className="sl-enter space-y-3" style={after(540)}>
          <ol className="grid grid-cols-4 gap-1.5 sm:grid-cols-2 lg:grid-cols-1">
            {STAGES.map((stage, idx) => {
              const isSelected = selectedStage === stage.id;
              const stageResult = results[stage.id];
              return (
                <li key={stage.id} className="flex">
                  <button
                    type="button"
                    data-testid={`judge-stage-${stage.index}`}
                    aria-current={isSelected ? "step" : undefined}
                    onClick={() => setSelectedStage(stage.id)}
                    className="sluice-btn flex min-h-[56px] w-full cursor-pointer items-center justify-center gap-3.5 rounded-[20px] p-2.5 text-left sm:justify-start sm:px-5 sm:py-4"
                    style={{
                      background: isSelected ? "var(--nav-bg)" : "transparent",
                      boxShadow: isSelected ? "var(--shadow-soft)" : "none",
                    }}
                  >
                    <span
                      className="grid h-9 w-9 shrink-0 place-items-center rounded-[11px] text-[15px] font-medium"
                      style={
                        isSelected
                          ? { background: "var(--accent)", color: "#FFFFFF" }
                          : stageResult
                            ? { background: "var(--status-active)", color: "#FFFFFF" }
                            : { background: "var(--soft)", color: "var(--ink)" }
                      }
                    >
                      {stageResult && !isSelected ? <Check className="h-4 w-4" aria-hidden="true" /> : idx + 1}
                    </span>
                    <span className="max-sm:sr-only">
                      <span className="block text-[18px] font-medium leading-[1.3]">{stage.title}</span>
                      <span className="block text-[14.5px]" style={{ color: "var(--ink-secondary)" }}>
                        {stage.short}
                      </span>
                      {stageResult && (
                        <span
                          className="block text-[13px] font-medium"
                          style={{ color: stageResult.mode === "live" ? "var(--status-active)" : "var(--status-degraded)" }}
                        >
                          {stageResult.mode === "live" ? "Verified Live" : "Simulated"}
                        </span>
                      )}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>

          <div className="space-y-2 px-2">
            <p className="tabular-nums text-[14px]" style={{ color: "var(--ink-secondary)" }}>
              {completedCount} / {STAGES.length} stages executed this session
            </p>
            <div className="h-1 overflow-hidden rounded-full" style={{ background: "var(--soft)" }}>
              <div
                className="sl-fill h-full"
                style={{ transform: filled(progressPct), background: "var(--accent)" }}
              />
            </div>
            <button
              type="button"
              onClick={() => void handleRefreshState()}
              hidden={DEMO_MODE}
              disabled={refreshing || isBusy}
              className="sluice-btn sl-btn sl-btn-soft text-[15px]"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} aria-hidden="true" />
              <span>{refreshing ? "Syncing…" : "Sync Live State"}</span>
            </button>
          </div>
        </div>

        {/* Right: the selected stage */}
        <section aria-label="Selected stage" style={after(660)} className="sl-card sl-enter min-w-0 sm:p-8 lg:rounded-[32px]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-[30px] font-semibold leading-[1.05] tracking-[-0.04em] sm:text-[40px]">
                {activeStageSpec.title}
              </h2>
              <p className="font-mono text-[12px]" style={{ color: "var(--ink-secondary)" }}>
                {activeStageSpec.methodTag}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {waiting ? (
                <span className="text-[14px]" style={{ color: "var(--ink-secondary)" }}>
                  Reading Stellar Testnet…
                </span>
              ) : (
                <StatusBadge
                  testId="judge-protocol-status"
                  simulated={isSimulated}
                  variant={reserves.variant}
                  label={reserves.label}
                />
              )}
              {isSimulated && (
                <div data-testid="judge-state-source">
                  <StatusBadge variant="degraded" label={SIMULATED_LABEL} />
                </div>
              )}
            </div>
          </div>

          <div
            data-testid="judge-state-bar"
            data-demo={isSimulated ? "simulated" : undefined}
            className="sl-inner mt-6 sm:p-7"
          >
            <p className="mb-4 text-[14px]" style={{ color: "var(--ink-secondary)" }}>
              Status <strong style={{ color: waiting ? undefined : reserves.color }}>{waiting ? "…" : shownState.status}</strong>
            </p>
            <div className="grid gap-3 sm:grid-cols-[1.5fr_1fr_1fr]">
              <div>
                <p style={{ color: "var(--ink-secondary)" }}>Vault holds</p>
                <p className="t-big whitespace-nowrap">
                  {vaultBefore !== null && (
                    <span className="font-medium" style={{ color: "var(--ink-faint)" }}>
                      {formatStroops(vaultBefore, 2)} &rarr;{" "}
                    </span>
                  )}
                  <span style={{ color: deficit > 0n ? "var(--status-frozen)" : "var(--ink)" }}>
                    {waiting ? "…" : formatStroops(shownState.actualRwaBalance, 2)}
                  </span>
                </p>
              </div>
              <div>
                <p style={{ color: "var(--ink-secondary)" }}>Owed to sellers</p>
                <p className="t-big">{waiting ? "…" : formatStroops(shownState.recordedRwaBalance, 2)}</p>
              </div>
              <div>
                <p style={{ color: "var(--ink-secondary)" }}>Missing</p>
                <p className="t-big" style={{ color: deficit > 0n ? "var(--status-frozen)" : "var(--ink)" }}>
                  {waiting ? "…" : formatStroops(shownState.deficit, 2)}
                </p>
              </div>
            </div>
            <div
              aria-hidden="true"
              className="mt-6 h-[18px] overflow-hidden rounded-full"
              style={{ background: deficit > 0n ? "var(--status-frozen-bg)" : "var(--canvas)" }}
            >
              <div
                className="sl-fill h-full rounded-full"
                style={{ transform: filled(waiting ? 0 : heldPct), background: "var(--ink)" }}
              />
            </div>
          </div>

          <p aria-live="polite" className="t-lead my-6">
            {activeResult
              ? explain(activeResult, !results.reconcile)
              : activeStageSpec.subtitle}
          </p>

          {runError && (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2.5 rounded-[18px] p-4 text-[14px] [overflow-wrap:anywhere]"
              style={{ backgroundColor: "var(--status-frozen-bg)", color: "var(--status-frozen)" }}
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{runError}</span>
            </div>
          )}

          {!activeResult && (
            <p className="mb-5 text-[15px]" style={{ color: "var(--ink-secondary)" }}>
              {DEMO_MODE
                ? "Show this stage to see its simulated state change and the verified Testnet transaction. Nothing is sent."
                : "Sluice's server-side Testnet accounts sign it, so you need no wallet. Each stage is state-aware and self-healing."}
            </p>
          )}

          <div
            data-testid={activeResult ? "judge-result" : undefined}
            data-demo={activeResult?.mode === "simulated" ? "simulated" : undefined}
          >
          {activeResult && (
            <div className="space-y-3">
              <StatusBadge
                variant={activeResult.mode === "live" ? "active" : "degraded"}
                label={
                  activeResult.mode === "live"
                    ? `Live Testnet · ${(activeResult.durationMs / 1000).toFixed(1)}s`
                    : "Simulated / Verified Seed"
                }
              />

              {activeResult.steps.map((step, idx) => (
                <div
                  key={`${step.action}-${idx}`}
                  className="sl-inner flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="font-semibold">{step.action}</p>
                    {step.txHash && (
                      <code className="font-mono text-[12px]" style={{ color: "var(--ink-secondary)" }}>
                        {truncateAddress(step.txHash, 8, 6)}
                      </code>
                    )}
                  </div>
                  {step.txHash && step.explorerUrl && (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void handleCopyHash(step.txHash!)}
                        className="sluice-btn sl-btn min-h-[44px] px-3.5 text-[15px]"
                        style={{ color: copiedHash === step.txHash ? "var(--status-active)" : "var(--ink)" }}
                      >
                        {copiedHash === step.txHash ? (
                          <Check className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <Copy className="h-4 w-4" aria-hidden="true" />
                        )}
                        <span>{copiedHash === step.txHash ? "Copied" : "Copy"}</span>
                      </button>
                      <a
                        data-testid="judge-inspector-tx-link"
                        href={step.explorerUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="sluice-btn sl-btn sl-btn-soft min-h-[44px] px-3.5 text-[15px]"
                      >
                        <span>Open in explorer</span>
                        <ExternalLink className="h-4 w-4" aria-hidden="true" />
                      </a>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="mt-[22px] flex flex-wrap gap-3">
            {primaryStage ? (
              <button
                type="button"
                data-testid={`judge-run-btn-${primaryStage.index}`}
                disabled={isBusy || waiting}
                onClick={() => void handleRunStage(primaryStage)}
                className="sluice-btn sl-btn sl-btn-primary"
              >
                {runningStage !== null && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                <span>
                  {runningSpec
                    ? `Executing Stage ${runningSpec.index} on Testnet…`
                    : primaryStage !== activeStageSpec
                      ? `${primaryStage.nextLabel}${DEMO_MODE ? " (Simulated)" : ""}`
                      : DEMO_MODE
                        ? `Show Stage ${primaryStage.index} (Simulated)`
                        : "Run on Testnet"}
                </span>
              </button>
            ) : (
              <Link href="/stats" className="sluice-btn sl-btn sl-btn-primary">
                See the reserves
              </Link>
            )}
            {activeResult && !isBusy && (
              <button
                type="button"
                data-testid={`judge-run-btn-${activeStageSpec.index}`}
                onClick={() => void handleRunStage(activeStageSpec)}
                className="sluice-btn sl-btn sl-btn-soft"
              >
                Run this stage again
              </button>
            )}
          </div>

          {details}
          </div>
        </section>
      </div>
    </div>
  );
}
