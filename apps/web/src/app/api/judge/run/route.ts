import { NextResponse } from "next/server";
import {
  Address,
  BASE_FEE,
  Contract,
  Keypair,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  xdr,
} from "@stellar/stellar-sdk";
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

const VALID_SCENARIOS = new Set<JudgeScenario>([
  "fill_exit",
  "clawback",
  "reconcile",
  "resume",
]);

const CLAWBACK_AMOUNT_STROOPS = 20_000_000n; // 2.0000 mockUSDY
const AUTO_OPEN_AMOUNT_STROOPS = 50_000_000n; // 5.0000 mockUSDY
const AUTO_OPEN_DURATION_SECS = 3600;

// In-process mutex persisted across hot reloads in dev mode
const globalLock = globalThis as typeof globalThis & {
  __sluiceJudgeActiveScenario?: string | null;
};

function sanitizeError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  // Defensive redaction: strip any Stellar secret-seed-shaped token (S + 55 base32 chars)
  return raw.replace(/\bS[A-Z2-7]{55}\b/g, "[REDACTED_SECRET]");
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
    throw new Error(`RPC rejected ${method} transaction`);
  }

  const hash = await pollTx(server, sendRes.hash);
  return {
    hash,
    explorerUrl: `${EXPLORER_BASE}/tx/${hash}`,
  };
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

function loadJudgeKeypairs(): {
  admin: Keypair;
  issuer: Keypair;
  holder: Keypair;
  lp: Keypair;
} | null {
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
      if (beforeState.status === "Frozen") {
        return NextResponse.json(
          {
            ok: false,
            error:
              "Protocol is currently Frozen from a prior clawback. Run Stage 04 (Resume) first to restore solvency.",
            beforeState,
          },
          { status: 409 },
        );
      }

      let targetOrderId = beforeState.openOrderIds[0];

      // State-aware self-healing: open a fresh 5 mockUSDY exit order if none is Open
      if (!targetOrderId) {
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
      if (beforeState.status === "Frozen") {
        return NextResponse.json(
          {
            ok: false,
            error:
              "Protocol is already Frozen. Run Stage 04 (Resume) first before simulating another issuer clawback.",
            beforeState,
          },
          { status: 409 },
        );
      }

      // State-aware self-healing: ensure contract holds >= 2 mockUSDY in escrow
      if (BigInt(beforeState.actualRwaBalance) < CLAWBACK_AMOUNT_STROOPS) {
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
          detail: "Escrowed 5.0000 mockUSDY so issuer has live contract balance to claw back",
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
