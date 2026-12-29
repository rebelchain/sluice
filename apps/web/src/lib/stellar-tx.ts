import {
  Address,
  BASE_FEE,
  Contract,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  xdr,
} from "@stellar/stellar-sdk";
import { DEMO_MODE, DEMO_TX_NOTICE } from "@/demo/seed";
import { DEPLOYMENT, EXPLORER_BASE } from "./stellar";

export type TxLifecycleStage =
  | "idle"
  | "simulating"
  | "awaiting_signature"
  | "submitting"
  | "confirmed"
  | "error";

export interface TxSubmissionReceipt {
  hash: string;
  explorerUrl: string;
}

const SETTLEMENT_ERROR_LABELS: Record<number, string> = {
  1: "Unauthorized signer",
  2: "Protocol is frozen due to a clawback reserve deficit",
  3: "Reserve deficit detected on-chain",
  4: "Invalid RWA amount",
  5: "Invalid auction duration (must be 60s to 86,400s)",
  6: "Order not found",
  7: "Order is no longer open",
  8: "Taker is not on the LP allowlist",
  9: "Slippage exceeded max_quote_amount",
  10: "Dual-oracle quote temporarily unavailable",
  11: "Arithmetic overflow",
};

function formatContractError(raw: string): string {
  const match = raw.match(/Error\(Contract,\s*#(\d+)\)/);
  if (match) {
    const code = Number(match[1]);
    if (SETTLEMENT_ERROR_LABELS[code]) {
      return `${SETTLEMENT_ERROR_LABELS[code]} (Contract #${code})`;
    }
  }
  return raw;
}

async function pollTransaction(
  server: rpc.Server,
  hash: string,
  maxAttempts = 25,
  intervalMs = 1500,
): Promise<TxSubmissionReceipt> {
  for (let i = 0; i < maxAttempts; i++) {
    const status = await server.getTransaction(hash);
    if (status.status === rpc.Api.GetTransactionStatus.SUCCESS) {
      return {
        hash,
        explorerUrl: `${EXPLORER_BASE}/tx/${hash}`,
      };
    }
    if (status.status === rpc.Api.GetTransactionStatus.FAILED) {
      throw new Error(`Transaction ${hash.slice(0, 10)}… failed on ledger`);
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
  throw new Error(`Transaction ${hash.slice(0, 10)}… confirmation timed out`);
}

async function executeSettlementWrite(params: {
  caller: string;
  method: string;
  args: xdr.ScVal[];
  signTransaction: (txXdr: string) => Promise<string>;
  onStage?: (stage: TxLifecycleStage) => void;
}): Promise<TxSubmissionReceipt> {
  if (DEMO_MODE) throw new Error(DEMO_TX_NOTICE);

  const { caller, method, args, signTransaction, onStage } = params;
  const server = new rpc.Server(DEPLOYMENT.rpcUrl);

  onStage?.("simulating");
  const account = await server.getAccount(caller);
  const contract = new Contract(DEPLOYMENT.contracts.sluiceSettlement);

  const builtTx = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: DEPLOYMENT.networkPassphrase,
  })
    .addOperation(contract.call(method, ...args))
    .setTimeout(120)
    .build();

  const sim = await server.simulateTransaction(builtTx);
  if (!rpc.Api.isSimulationSuccess(sim)) {
    const errMsg = rpc.Api.isSimulationError(sim)
      ? formatContractError(sim.error)
      : "Transaction simulation failed";
    throw new Error(errMsg);
  }

  const preparedTx = rpc.assembleTransaction(builtTx, sim).build();

  onStage?.("awaiting_signature");
  const signedXdr = await signTransaction(preparedTx.toXDR());
  const signedTx = TransactionBuilder.fromXDR(
    signedXdr,
    DEPLOYMENT.networkPassphrase,
  );

  onStage?.("submitting");
  const sendRes = await server.sendTransaction(signedTx);
  if (sendRes.status === "ERROR") {
    throw new Error("Soroban RPC rejected the signed transaction");
  }

  const receipt = await pollTransaction(server, sendRes.hash);
  onStage?.("confirmed");
  return receipt;
}

export async function submitOpenExit(params: {
  seller: string;
  rwaAmountStroops: string;
  durationSecs: number;
  signTransaction: (txXdr: string) => Promise<string>;
  onStage?: (stage: TxLifecycleStage) => void;
}): Promise<TxSubmissionReceipt> {
  return executeSettlementWrite({
    caller: params.seller,
    method: "open_exit",
    args: [
      new Address(params.seller).toScVal(),
      nativeToScVal(BigInt(params.rwaAmountStroops), { type: "i128" }),
      nativeToScVal(BigInt(params.durationSecs), { type: "u64" }),
    ],
    signTransaction: params.signTransaction,
    onStage: params.onStage,
  });
}

export async function submitFillExit(params: {
  taker: string;
  orderId: number;
  maxQuoteAmountStroops: string;
  signTransaction: (txXdr: string) => Promise<string>;
  onStage?: (stage: TxLifecycleStage) => void;
}): Promise<TxSubmissionReceipt> {
  return executeSettlementWrite({
    caller: params.taker,
    method: "fill_exit",
    args: [
      nativeToScVal(BigInt(params.orderId), { type: "u64" }),
      new Address(params.taker).toScVal(),
      nativeToScVal(BigInt(params.maxQuoteAmountStroops), { type: "i128" }),
    ],
    signTransaction: params.signTransaction,
    onStage: params.onStage,
  });
}

export async function submitReconcileReserves(params: {
  caller: string;
  signTransaction: (txXdr: string) => Promise<string>;
  onStage?: (stage: TxLifecycleStage) => void;
}): Promise<TxSubmissionReceipt> {
  return executeSettlementWrite({
    caller: params.caller,
    method: "reconcile_and_trip",
    args: [],
    signTransaction: params.signTransaction,
    onStage: params.onStage,
  });
}
