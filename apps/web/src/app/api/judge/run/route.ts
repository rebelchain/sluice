import { NextResponse } from "next/server";
import {
  Address,
  BASE_FEE,
  Contract,
  Keypair,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";
import { DEMO_MODE, DEMO_TX_NOTICE } from "@/demo/seed";
import {
  DEPLOYMENT,
  EXPLORER_BASE,
  computeDutchAuctionQuote,
  readExitBoardSnapshot,
  type ProtocolStateSnapshot,
} from "@/lib/stellar";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

type JudgeScenario = "fill_exit" | "clawback" | "reconcile" | "resume";

interface JudgeStepResult {
  action: string;
  actor: string;
  detail: string;
  txHash: string | null;
  explorerUrl: string | null;
}

interface JudgeCompactState {
  status: ProtocolStateSnapshot["status"];
  actualRwaBalance: string;
  recordedRwaBalance: string;
  deficit: string;
  orderCount: number;
  openOrderIds: number[];
  oraclePrice: string | null;
}

interface JudgeKeypairs {
  admin: Keypair;
  issuer: Keypair;
  holder: Keypair;
  lp: Keypair;
}

const VALID_SCENARIOS = new Set<JudgeScenario>([
  "fill_exit",
  "clawback",
  "reconcile",
  "resume",
]);

const CLAWBACK_AMOUNT_STROOPS = 20_000_000n; // 2.0000 mockUSDY
const AUTO_OPEN_AMOUNT_STROOPS = 50_000_000n; // 5.0000 mockUSDY
const AUTO_OPEN_DURATION_SECS = 3600;

// P0-1 & P0-2 thresholds (7 decimals / stroops)
const LP_USDC_MIN_THRESHOLD_STROOPS = 100_000_000n; // 10.0000 USDC
const HOLDER_USDC_RESERVE_STROOPS = 50_000_000n; // 5.0000 USDC reserve
const HOLDER_USDY_MIN_THRESHOLD_STROOPS = 150_000_000n; // 15.0000 mockUSDY
const HOLDER_USDY_TOPUP_STROOPS = 500_000_000n; // 50.0000 mockUSDY

// P0-4 bounded retry delay for tx_bad_seq
const TX_BAD_SEQ_RETRY_DELAY_MS = 2000;

// In-process mutex persisted across hot reloads in dev mode
const globalLock = globalThis as typeof globalThis & {
  __sluiceJudgeActiveScenario?: string | null;
};

function sanitizeError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  // Defensive redaction: strip any Stellar secret-seed-shaped token (S + 55 base32 chars)
  return raw.replace(/\bS[A-Z2-7]{55}\b/g, "[REDACTED_SECRET]");
}

function extractSendErrorCode(errOrSendRes: unknown): string {
  if (errOrSendRes && typeof errOrSendRes === "object") {
    const maybeRes = errOrSendRes as { errorResult?: unknown };
    const er = maybeRes.errorResult as
      | { result?: unknown; switch?: () => { name?: string } }
      | undefined;
    try {
      if (er) {
        const inner = typeof er.result === "function" ? er.result() : er.result;
        const sw =
          inner && typeof inner === "object" && "switch" in inner
            ? (inner as { switch: () => { name?: string } }).switch()
            : typeof er.switch === "function"
              ? er.switch()
              : null;
        if (sw?.name) return sw.name;
      }
    } catch {
      // Fall back to string inspection
    }
  }
  return "ERROR";
}

function isTxBadSeqError(errOrSendRes: unknown): boolean {
  const code = extractSendErrorCode(errOrSendRes);
  if (/tx_bad_seq|txbadseq/i.test(code)) return true;
  const text =
    errOrSendRes instanceof Error
      ? errOrSendRes.message
      : String(errOrSendRes ?? "");
  return /tx_bad_seq|txbadseq/i.test(text);
}

async function readCompactState(): Promise<JudgeCompactState> {
  const snap = await readExitBoardSnapshot(12_000);
  if (snap.dataSource !== "live") {
    throw new Error(snap.fallbackReason ?? "Soroban Testnet RPC unreachable");
  }
  return {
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

async function readSacBalance(
  server: rpc.Server,
  tokenContractId: string,
  accountPublicKey: string,
): Promise<bigint> {
  const account = await server.getAccount(accountPublicKey);
  const contract = new Contract(tokenContractId);
  const built = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: DEPLOYMENT.networkPassphrase,
  })
    .addOperation(
      contract.call("balance", new Address(accountPublicKey).toScVal()),
    )
    .setTimeout(60)
    .build();

  const sim = await server.simulateTransaction(built);
  if (!rpc.Api.isSimulationSuccess(sim) || !sim.result?.retval) {
    throw new Error(`Failed to read SAC balance for ${tokenContractId}`);
  }
  const raw = scValToNative(sim.result.retval);
  return typeof raw === "bigint" ? raw : BigInt(String(raw ?? 0));
}

async function pollTx(
  server: rpc.Server,
  hash: string,
  maxAttempts = 30,
  intervalMs = 1500,
): Promise<string> {
  for (let i = 0; i < maxAttempts; i++) {
    const res = await server.getTransaction(hash);
    if (res.status === rpc.Api.GetTransactionStatus.SUCCESS) {
      return hash;
    }
    if (res.status === rpc.Api.GetTransactionStatus.FAILED) {
      throw new Error(`Transaction ${hash.slice(0, 10)}… failed on ledger`);
    }
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  throw new Error(`Transaction ${hash.slice(0, 10)}… confirmation timed out`);
}

async function invokeAsKeypair(
  server: rpc.Server,
  signer: Keypair,
  contractId: string,
  method: string,
  args: xdr.ScVal[],
): Promise<{ hash: string; explorerUrl: string }> {
  // P0-4: 1x bounded retry on tx_bad_seq with fresh account sequence fetch
  const maxAttempts = 2;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const account = await server.getAccount(signer.publicKey());
      const contract = new Contract(contractId);

      const built = new TransactionBuilder(account, {
        fee: BASE_FEE,
        networkPassphrase: DEPLOYMENT.networkPassphrase,
      })
        .addOperation(contract.call(method, ...args))
        .setTimeout(120)
        .build();

      const sim = await server.simulateTransaction(built);
      if (!rpc.Api.isSimulationSuccess(sim)) {
        const errText = rpc.Api.isSimulationError(sim)
          ? sim.error
          : `Simulation failed for ${method}`;
        throw new Error(`${method} simulation failed: ${errText}`);
      }

      const prepared = rpc.assembleTransaction(built, sim).build();
      prepared.sign(signer);

      const sendRes = await server.sendTransaction(prepared);
      if (sendRes.status === "ERROR") {
        if (attempt < maxAttempts && isTxBadSeqError(sendRes)) {
          await new Promise((r) => setTimeout(r, TX_BAD_SEQ_RETRY_DELAY_MS));
          continue;
        }
        const errCode = extractSendErrorCode(sendRes);
        throw new Error(`RPC rejected ${method} transaction (${errCode})`);
      }

      const hash = await pollTx(server, sendRes.hash);
      return {
        hash,
        explorerUrl: `${EXPLORER_BASE}/tx/${hash}`,
      };
    } catch (err) {
      if (attempt < maxAttempts && isTxBadSeqError(err)) {
        await new Promise((r) => setTimeout(r, TX_BAD_SEQ_RETRY_DELAY_MS));
        continue;
      }
      throw err;
    }
  }

  throw new Error(`Failed to execute ${method} after retry`);
}

async function simulateExpectingRejection(
  server: rpc.Server,
  callerPublicKey: string,
  contractId: string,
  method: string,
  args: xdr.ScVal[],
): Promise<{ rejected: boolean; reason: string }> {
  const account = await server.getAccount(callerPublicKey);
  const contract = new Contract(contractId);
  const built = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: DEPLOYMENT.networkPassphrase,
  })
    .addOperation(contract.call(method, ...args))
    .setTimeout(60)
    .build();

  const sim = await server.simulateTransaction(built);
  if (rpc.Api.isSimulationError(sim)) {
    return { rejected: true, reason: sim.error };
  }
  return { rejected: false, reason: "Unexpectedly succeeded" };
}

// P0-2: Ensure sluice-holder has >= 15 mockUSDY before calling open_exit
async function ensureHolderMockUsdy(
  server: rpc.Server,
  keys: JudgeKeypairs,
  steps: JudgeStepResult[],
): Promise<void> {
  const holderUsdy = await readSacBalance(
    server,
    DEPLOYMENT.contracts.mockUsdySac,
    keys.holder.publicKey(),
  );
  if (holderUsdy < HOLDER_USDY_MIN_THRESHOLD_STROOPS) {
    const mintRes = await invokeAsKeypair(
      server,
      keys.issuer,
      DEPLOYMENT.contracts.mockUsdySac,
      "mint",
      [
        new Address(keys.holder.publicKey()).toScVal(),
        nativeToScVal(HOLDER_USDY_TOPUP_STROOPS, { type: "i128" }),
      ],
    );
    steps.push({
      action: "SAC mint (holder mockUSDY top-up)",
      actor: "sluice-issuer",
      detail: `Topped up sluice-holder with 50.0000 mockUSDY (prior balance ${(Number(holderUsdy) / 1e7).toFixed(4)} mockUSDY)`,
      txHash: mintRes.hash,
      explorerUrl: mintRes.explorerUrl,
    });
  }
}

// P0-1: Closed-loop USDC recycler from sluice-holder -> sluice-lp
async function ensureLpUsdcLiquidity(
  server: rpc.Server,
  keys: JudgeKeypairs,
  requiredAmount: bigint,
  steps: JudgeStepResult[],
): Promise<void> {
  const lpUsdc = await readSacBalance(
    server,
    DEPLOYMENT.contracts.usdcSac,
    keys.lp.publicKey(),
  );
  const targetThreshold =
    requiredAmount > LP_USDC_MIN_THRESHOLD_STROOPS
      ? requiredAmount
      : LP_USDC_MIN_THRESHOLD_STROOPS;

  if (lpUsdc < targetThreshold) {
    const holderUsdc = await readSacBalance(
      server,
      DEPLOYMENT.contracts.usdcSac,
      keys.holder.publicKey(),
    );
    const transferable =
      holderUsdc > HOLDER_USDC_RESERVE_STROOPS
        ? holderUsdc - HOLDER_USDC_RESERVE_STROOPS
        : 0n;

    if (transferable > 0n) {
      const transferRes = await invokeAsKeypair(
        server,
        keys.holder,
        DEPLOYMENT.contracts.usdcSac,
        "transfer",
        [
          new Address(keys.holder.publicKey()).toScVal(),
          new Address(keys.lp.publicKey()).toScVal(),
          nativeToScVal(transferable, { type: "i128" }),
        ],
      );
      steps.push({
        action: "USDC rebalance (holder -> lp)",
        actor: "sluice-holder",
        detail: `Recycled ${(Number(transferable) / 1e7).toFixed(4)} USDC from sluice-holder to sluice-lp (keeping 5.0000 USDC reserve)`,
        txHash: transferRes.hash,
        explorerUrl: transferRes.explorerUrl,
      });
    }
  }
}

// P0-3: Auto-recover protocol from Frozen before executing Stage 01 or Stage 02
async function recoverFromFrozenIfNeeded(
  server: rpc.Server,
  keys: JudgeKeypairs,
  currentState: JudgeCompactState,
  steps: JudgeStepResult[],
): Promise<JudgeCompactState> {
  if (currentState.status !== "Frozen") {
    return currentState;
  }

  const actual = BigInt(currentState.actualRwaBalance);
  const recorded = BigInt(currentState.recordedRwaBalance);
  const shortfall = recorded > actual ? recorded - actual : 0n;

  if (shortfall > 0n) {
    const mintRes = await invokeAsKeypair(
      server,
      keys.issuer,
      DEPLOYMENT.contracts.mockUsdySac,
      "mint",
      [
        new Address(DEPLOYMENT.contracts.sluiceSettlement).toScVal(),
        nativeToScVal(shortfall, { type: "i128" }),
      ],
    );
    steps.push({
      action: "SAC mint (auto-recover deficit)",
      actor: "sluice-issuer",
      detail: `Replenished exact ${(Number(shortfall) / 1e7).toFixed(4)} mockUSDY shortfall before resuming Frozen protocol`,
      txHash: mintRes.hash,
      explorerUrl: mintRes.explorerUrl,
    });
  }

  const resumeRes = await invokeAsKeypair(
    server,
    keys.admin,
    DEPLOYMENT.contracts.sluiceSettlement,
    "resume_after_reconciliation",
    [],
  );
  steps.push({
    action: "resume_after_reconciliation (auto-recover)",
    actor: "sluice-admin",
    detail:
      "Automatically restored Active status from prior Frozen state before executing requested stage",
    txHash: resumeRes.hash,
    explorerUrl: resumeRes.explorerUrl,
  });

  return readCompactState();
}

function loadJudgeKeypairs(): JudgeKeypairs | null {
  const adminSec = process.env.JUDGE_ADMIN_SECRET?.trim();
  const issuerSec = process.env.JUDGE_ISSUER_SECRET?.trim();
  const holderSec = process.env.JUDGE_HOLDER_SECRET?.trim();
  const lpSec = process.env.JUDGE_LP_SECRET?.trim();

  if (!adminSec || !issuerSec || !holderSec || !lpSec) {
    return null;
  }

  return {
    admin: Keypair.fromSecret(adminSec),
    issuer: Keypair.fromSecret(issuerSec),
    holder: Keypair.fromSecret(holderSec),
    lp: Keypair.fromSecret(lpSec),
  };
}

export async function POST(request: Request) {
  if (DEMO_MODE) {
    return NextResponse.json({ ok: false, error: DEMO_TX_NOTICE }, { status: 403 });
  }

  let body: { scenario?: string };
  try {
    body = (await request.json()) as { scenario?: string };
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid JSON request body." },
      { status: 400 },
    );
  }

  const scenario = body.scenario as JudgeScenario | undefined;
  if (!scenario || !VALID_SCENARIOS.has(scenario)) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "Invalid scenario. Expected one of: fill_exit, clawback, reconcile, resume.",
      },
      { status: 400 },
    );
  }

  const keys = loadJudgeKeypairs();
  if (!keys) {
    return NextResponse.json(
      {
        ok: false,
        fallbackAllowed: true,
        error:
          "Server-side JUDGE_* Testnet credentials are not configured in this environment.",
      },
      { status: 503 },
    );
  }

  if (globalLock.__sluiceJudgeActiveScenario) {
    return NextResponse.json(
      {
        ok: false,
        error: `Scenario "${globalLock.__sluiceJudgeActiveScenario}" is currently executing on Testnet. Wait for completion before triggering another stage.`,
      },
      { status: 409 },
    );
  }

  globalLock.__sluiceJudgeActiveScenario = scenario;
  const startedAt = Date.now();
  const steps: JudgeStepResult[] = [];

  try {
    const server = new rpc.Server(DEPLOYMENT.rpcUrl);
    const beforeState = await readCompactState();

    if (scenario === "fill_exit") {
      // P0-3: Auto-recover if left Frozen by a previous judge session
      const workingState = await recoverFromFrozenIfNeeded(
        server,
        keys,
        beforeState,
        steps,
      );

      let targetOrderId = workingState.openOrderIds[0];

      // State-aware self-healing: open a fresh 5 mockUSDY exit order if none is Open
      if (!targetOrderId) {
        // P0-2: Auto-topup holder mockUSDY if < 15 mockUSDY
        await ensureHolderMockUsdy(server, keys, steps);

        const openRes = await invokeAsKeypair(
          server,
          keys.holder,
          DEPLOYMENT.contracts.sluiceSettlement,
          "open_exit",
          [
            new Address(keys.holder.publicKey()).toScVal(),
            nativeToScVal(AUTO_OPEN_AMOUNT_STROOPS, { type: "i128" }),
            nativeToScVal(BigInt(AUTO_OPEN_DURATION_SECS), { type: "u64" }),
          ],
        );
        const refreshed = await readCompactState();
        targetOrderId = refreshed.openOrderIds[0] ?? refreshed.orderCount;
        steps.push({
          action: "open_exit (auto-seeded)",
          actor: "sluice-holder",
          detail: `Escrowed 5.0000 mockUSDY as Order #${targetOrderId} (3600s Dutch Auction)`,
          txHash: openRes.hash,
          explorerUrl: openRes.explorerUrl,
        });
      }

      // Read fresh order + oracle price to compute deterministic max_quote_amount (+100 bps buffer)
      const snap = await readExitBoardSnapshot(12_000);
      const targetOrder = snap.orders.find((o) => o.orderId === targetOrderId);
      if (!targetOrder) {
        throw new Error(`Order #${targetOrderId} not found after state refresh`);
      }
      const oraclePrice = snap.oraclePrice?.price ?? "10000000";
      const localQuote = computeDutchAuctionQuote(
        targetOrder,
        oraclePrice,
        Math.floor(Date.now() / 1000),
      );
      // +100 bps ceiling so auth-tree stays valid across ledger jitter; exact surplus is refunded atomically
      const maxQuote = (BigInt(localQuote.quoteAmount) * 10_100n) / 10_000n;

      // P0-1: Recycle USDC from holder -> lp if lp balance is below maxQuote or 10 USDC
      await ensureLpUsdcLiquidity(server, keys, maxQuote, steps);

      const fillRes = await invokeAsKeypair(
        server,
        keys.lp,
        DEPLOYMENT.contracts.sluiceSettlement,
        "fill_exit",
        [
          nativeToScVal(BigInt(targetOrderId), { type: "u64" }),
          new Address(keys.lp.publicKey()).toScVal(),
          nativeToScVal(maxQuote, { type: "i128" }),
        ],
      );

      steps.push({
        action: "fill_exit (1-tx atomic)",
        actor: "sluice-lp",
        detail: `Filled Order #${targetOrderId} with max_quote_amount cap; exact USDC forwarded to seller & surplus refunded`,
        txHash: fillRes.hash,
        explorerUrl: fillRes.explorerUrl,
      });
    } else if (scenario === "clawback") {
      // P0-3: Auto-recover if left Frozen by a previous judge session
      const workingState = await recoverFromFrozenIfNeeded(
        server,
        keys,
        beforeState,
        steps,
      );

      // State-aware self-healing: ensure contract holds >= 2 mockUSDY in escrow
      if (BigInt(workingState.actualRwaBalance) < CLAWBACK_AMOUNT_STROOPS) {
        // P0-2: Auto-topup holder mockUSDY if < 15 mockUSDY
        await ensureHolderMockUsdy(server, keys, steps);

        const openRes = await invokeAsKeypair(
          server,
          keys.holder,
          DEPLOYMENT.contracts.sluiceSettlement,
          "open_exit",
          [
            new Address(keys.holder.publicKey()).toScVal(),
            nativeToScVal(AUTO_OPEN_AMOUNT_STROOPS, { type: "i128" }),
            nativeToScVal(BigInt(AUTO_OPEN_DURATION_SECS), { type: "u64" }),
          ],
        );
        steps.push({
          action: "open_exit (auto-seeded)",
          actor: "sluice-holder",
          detail:
            "Escrowed 5.0000 mockUSDY so issuer has live contract balance to claw back",
          txHash: openRes.hash,
          explorerUrl: openRes.explorerUrl,
        });
      }

      const clawbackRes = await invokeAsKeypair(
        server,
        keys.issuer,
        DEPLOYMENT.contracts.mockUsdySac,
        "clawback",
        [
          new Address(DEPLOYMENT.contracts.sluiceSettlement).toScVal(),
          nativeToScVal(CLAWBACK_AMOUNT_STROOPS, { type: "i128" }),
        ],
      );

      steps.push({
        action: "SAC clawback (L1 regulatory burn)",
        actor: "sluice-issuer",
        detail:
          "Clawed back 2.0000 mockUSDY directly from sluice-settlement escrow without calling the contract",
        txHash: clawbackRes.hash,
        explorerUrl: clawbackRes.explorerUrl,
      });
    } else if (scenario === "reconcile") {
      // P0-3: Idempotent handling if protocol is already Frozen
      if (beforeState.status === "Frozen") {
        steps.push({
          action: "reconcile_and_trip (already Frozen)",
          actor: "state-check",
          detail: `Protocol is already Frozen with ${(Number(beforeState.deficit) / 1e7).toFixed(4)} mockUSDY deficit recorded on-chain`,
          txHash: null,
          explorerUrl: null,
        });
      } else {
        const reconcileRes = await invokeAsKeypair(
          server,
          keys.lp,
          DEPLOYMENT.contracts.sluiceSettlement,
          "reconcile_and_trip",
          [],
        );
        steps.push({
          action: "reconcile_and_trip (permissionless)",
          actor: "sluice-lp",
          detail:
            "Compared actual SAC balance vs recorded escrow liability and committed circuit-breaker state on-chain",
          txHash: reconcileRes.hash,
          explorerUrl: reconcileRes.explorerUrl,
        });
      }

      // RED control verification: prove new open_exit is rejected while Frozen
      const midState = await readCompactState();
      if (midState.status === "Frozen") {
        const redCheck = await simulateExpectingRejection(
          server,
          keys.holder.publicKey(),
          DEPLOYMENT.contracts.sluiceSettlement,
          "open_exit",
          [
            new Address(keys.holder.publicKey()).toScVal(),
            nativeToScVal(10_000_000n, { type: "i128" }),
            nativeToScVal(BigInt(AUTO_OPEN_DURATION_SECS), { type: "u64" }),
          ],
        );
        steps.push({
          action: "RED control: open_exit rejected",
          actor: "simulation",
          detail: redCheck.rejected
            ? "Confirmed: new open_exit rejected with ProtocolFrozen (Contract #2)"
            : "Warning: open_exit simulation did not reject",
          txHash: null,
          explorerUrl: null,
        });
      }
    } else if (scenario === "resume") {
      const actual = BigInt(beforeState.actualRwaBalance);
      const recorded = BigInt(beforeState.recordedRwaBalance);
      const shortfall = recorded > actual ? recorded - actual : 0n;

      // P0-3: Idempotent handling if protocol is already Active with zero deficit
      if (
        beforeState.status === "Active" &&
        BigInt(beforeState.deficit) === 0n &&
        shortfall === 0n
      ) {
        steps.push({
          action: "resume_after_reconciliation (already Active)",
          actor: "state-check",
          detail:
            "Protocol is already Active with 0.0000 mockUSDY deficit; no recovery transaction needed",
          txHash: null,
          explorerUrl: null,
        });
      } else {
        // State-aware self-healing: replenish exact shortfall before solvency-gated resume
        if (shortfall > 0n) {
          const mintRes = await invokeAsKeypair(
            server,
            keys.issuer,
            DEPLOYMENT.contracts.mockUsdySac,
            "mint",
            [
              new Address(DEPLOYMENT.contracts.sluiceSettlement).toScVal(),
              nativeToScVal(shortfall, { type: "i128" }),
            ],
          );
          steps.push({
            action: "SAC mint (deficit replenishment)",
            actor: "sluice-issuer",
            detail: `Replenished exact ${(Number(shortfall) / 1e7).toFixed(4)} mockUSDY shortfall to sluice-settlement`,
            txHash: mintRes.hash,
            explorerUrl: mintRes.explorerUrl,
          });
        }

        const resumeRes = await invokeAsKeypair(
          server,
          keys.admin,
          DEPLOYMENT.contracts.sluiceSettlement,
          "resume_after_reconciliation",
          [],
        );
        steps.push({
          action: "resume_after_reconciliation",
          actor: "sluice-admin",
          detail:
            "Verified actual_rwa_balance >= recorded_rwa_balance on-chain and restored Active status",
          txHash: resumeRes.hash,
          explorerUrl: resumeRes.explorerUrl,
        });
      }
    }

    const afterState = await readCompactState();

    return NextResponse.json({
      ok: true,
      mode: "live",
      scenario,
      beforeState,
      afterState,
      steps,
      durationMs: Date.now() - startedAt,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        scenario,
        error: sanitizeError(err),
        steps,
        durationMs: Date.now() - startedAt,
      },
      { status: 500 },
    );
  } finally {
    globalLock.__sluiceJudgeActiveScenario = null;
  }
}
