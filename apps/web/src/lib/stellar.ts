import {
  Account,
  BASE_FEE,
  Contract,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";
import testnetManifest from "@deployments/testnet.json";

export const DEPLOYMENT = testnetManifest;
export const EXPLORER_BASE = "https://stellar.expert/explorer/testnet";

export type ProtocolStatusLabel = "Active" | "Frozen";
export type OrderStatusLabel = "Open" | "Filled" | "Cancelled";
export type OracleHealthLabel = "Healthy" | "Degraded";
export type DataSourceLabel = "live" | "simulated";

export interface OraclePriceSnapshot {
  price: string; // i128 stroops (7dp)
  basePrice: string;
  reflectorPrice: string;
  chainlinkPrice: string;
  deviationBps: number;
  timestamp: number; // unix seconds
  weekendMode: boolean;
}

export interface OracleConfigSnapshot {
  reflector: string;
  reflectorAsset: string;
  chainlinkProxy: string;
  maxStaleness: number;
  maxDeviationBps: number;
  weekendMode: boolean;
  weekendHaircutBps: number;
}

export interface ProtocolStateSnapshot {
  status: ProtocolStatusLabel;
  recordedRwaBalance: string; // i128 stroops
  actualRwaBalance: string; // i128 stroops
  deficit: string; // i128 stroops
  orderCount: number;
  allowlistEnabled: boolean;
  lastTripAt: number;
}

export interface ExitOrderSnapshot {
  orderId: number;
  seller: string;
  rwaAmount: string; // i128 stroops
  createdAt: number; // unix seconds
  durationSecs: number;
  startBps: number;
  floorBps: number;
  status: OrderStatusLabel;
}

export interface QuoteSnapshot {
  orderId: number;
  oraclePrice: string;
  discountBps: number;
  unitPrice: string;
  quoteAmount: string;
  elapsedSecs: number;
}

export interface ExitBoardSnapshot {
  dataSource: DataSourceLabel;
  fallbackReason: string | null;
  fetchedAt: number; // unix seconds
  oracleHealth: OracleHealthLabel;
  oracleErrorReason: string | null;
  oraclePrice: OraclePriceSnapshot | null;
  oracleConfig: OracleConfigSnapshot;
  protocolState: ProtocolStateSnapshot;
  orders: ExitOrderSnapshot[];
  quotes: Record<number, QuoteSnapshot>;
}

const PRICE_ERROR_LABELS: Record<number, string> = {
  1: "Unauthorized",
  2: "Reflector oracle unavailable",
  3: "Chainlink oracle unavailable",
  4: "Invalid oracle price",
  5: "Stale oracle feed (> max staleness)",
  6: "Cross-oracle deviation exceeded (> 150 bps)",
  7: "Invalid oracle config",
  8: "Arithmetic overflow",
};

function toBigIntString(value: unknown, fallback = "0"): string {
  if (typeof value === "bigint") return value.toString();
  if (typeof value === "number" && Number.isFinite(value)) return Math.trunc(value).toString();
  if (typeof value === "string" && /^-?\d+$/.test(value)) return value;
  return fallback;
}

function toNumber(value: unknown, fallback = 0): number {
  if (typeof value === "bigint") return Number(value);
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
  }
  return fallback;
}

function toStringVal(value: unknown, fallback = ""): string {
  if (typeof value === "string") return value;
  if (value !== null && value !== undefined && typeof (value as { toString: () => string }).toString === "function") {
    return (value as { toString: () => string }).toString();
  }
  return fallback;
}

function parseProtocolStatus(raw: unknown): ProtocolStatusLabel {
  if (raw === 1 || raw === 1n || raw === "Frozen") return "Frozen";
  if (Array.isArray(raw) && raw[0] === "Frozen") return "Frozen";
  return "Active";
}

function parseOrderStatus(raw: unknown): OrderStatusLabel {
  if (raw === 1 || raw === 1n || raw === "Filled") return "Filled";
  if (raw === 2 || raw === 2n || raw === "Cancelled") return "Cancelled";
  if (Array.isArray(raw)) {
    if (raw[0] === "Filled") return "Filled";
    if (raw[0] === "Cancelled") return "Cancelled";
  }
  return "Open";
}

function extractContractErrorCode(errorMessage: string): number | null {
  const match = errorMessage.match(/Error\(Contract,\s*#(\d+)\)/);
  return match ? Number(match[1]) : null;
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out after ${timeoutMs}ms`)), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function simulateRead(
  server: rpc.Server,
  contractId: string,
  method: string,
  args: xdr.ScVal[] = [],
): Promise<unknown> {
  const contract = new Contract(contractId);
  const source = new Account(DEPLOYMENT.accounts.holder, "0");
  const tx = new TransactionBuilder(source, {
    fee: BASE_FEE,
    networkPassphrase: DEPLOYMENT.networkPassphrase,
  })
    .addOperation(contract.call(method, ...args))
    .setTimeout(30)
    .build();

  const sim = await server.simulateTransaction(tx);
  if (!rpc.Api.isSimulationSuccess(sim)) {
    const errText = rpc.Api.isSimulationError(sim) ? sim.error : "Simulation failed";
    throw new Error(errText);
  }
  if (!sim.result?.retval) {
    return null;
  }
  return scValToNative(sim.result.retval);
}

/**
 * Deterministic Dutch Auction math matching contracts/sluice-settlement/src/lib.rs.
 */
export function computeDutchAuctionQuote(
  order: ExitOrderSnapshot,
  oraclePriceStroops: string,
  nowSecs: number,
): {
  elapsedSecs: number;
  remainingSecs: number;
  progressPct: number;
  discountBps: number;
  unitPrice: string;
  quoteAmount: string;
  maxQuoteAmount: string;
  atFloor: boolean;
} {
  const rawElapsed = Math.max(0, Math.floor(nowSecs - order.createdAt));
  const duration = Math.max(1, order.durationSecs);
  const clampedElapsed = Math.min(rawElapsed, duration);
  const remainingSecs = Math.max(0, duration - rawElapsed);
  const progressPct = Math.min(100, Math.max(0, (clampedElapsed / duration) * 100));

  const bpsRange = Math.max(0, order.startBps - order.floorBps);
  const decay = Math.floor((bpsRange * clampedElapsed) / duration);
  const discountBps = Math.max(order.floorBps, order.startBps - decay);
  const atFloor = discountBps <= order.floorBps || rawElapsed >= duration;

  const oracle = BigInt(oraclePriceStroops || "10000000");
  const rwa = BigInt(order.rwaAmount || "0");
  const unitPrice = (oracle * BigInt(discountBps)) / 10_000n;
  const quoteAmount = (rwa * unitPrice) / 10_000_000n;
  // +25 bps slippage buffer; sluice-settlement refunds (max_quote_amount - quote_amount) atomically.
  const maxQuoteAmount = (quoteAmount * 10_025n) / 10_000n;

  return {
    elapsedSecs: clampedElapsed,
    remainingSecs,
    progressPct,
    discountBps,
    unitPrice: unitPrice.toString(),
    quoteAmount: quoteAmount.toString(),
    maxQuoteAmount: maxQuoteAmount.toString(),
    atFloor,
  };
}

/**
 * Deterministic fallback snapshot mirroring verified live Testnet deployment state.
 * Always surfaced with explicit "Simulated / Cached" badge in the UI.
 */
export function buildDemoSeedSnapshot(reason: string): ExitBoardSnapshot {
  const now = Math.floor(Date.now() / 1000);
  const order2CreatedAt = now - 840; // 14 minutes elapsed into a 1-hour auction for live decay preview
  const oraclePrice: OraclePriceSnapshot = {
    price: "9999250", // $0.9999250
    basePrice: "9999250",
    reflectorPrice: "9999000",
    chainlinkPrice: "9999500",
    deviationBps: 1,
    timestamp: now - 42,
    weekendMode: false,
  };

  const orders: ExitOrderSnapshot[] = [
    {
      orderId: 2,
      seller: DEPLOYMENT.accounts.holder,
      rwaAmount: "100000000", // 10.0000 mockUSDY
      createdAt: order2CreatedAt,
      durationSecs: 3600,
      startBps: 9950,
      floorBps: 9200,
      status: "Open",
    },
    {
      orderId: 1,
      seller: DEPLOYMENT.accounts.holder,
      rwaAmount: "50000000", // 5.0000 mockUSDY
      createdAt: now - 5400,
      durationSecs: 3600,
      startBps: 9950,
      floorBps: 9200,
      status: "Filled",
    },
  ];

  const q2 = computeDutchAuctionQuote(orders[0], oraclePrice.price, now);

  return {
    dataSource: "simulated",
    fallbackReason: reason,
    fetchedAt: now,
    oracleHealth: "Healthy",
    oracleErrorReason: null,
    oraclePrice,
    oracleConfig: {
      reflector: DEPLOYMENT.contracts.reflectorOracle,
      reflectorAsset: DEPLOYMENT.feeds.reflectorAsset,
      chainlinkProxy: DEPLOYMENT.contracts.chainlinkProxy,
      maxStaleness: 90_000,
      maxDeviationBps: 150,
      weekendMode: false,
      weekendHaircutBps: 50,
    },
    protocolState: {
      status: "Active",
      recordedRwaBalance: "100000000",
      actualRwaBalance: "100000000",
      deficit: "0",
      orderCount: 2,
      allowlistEnabled: false,
      lastTripAt: now - 3600,
    },
    orders,
    quotes: {
      2: {
        orderId: 2,
        oraclePrice: oraclePrice.price,
        discountBps: q2.discountBps,
        unitPrice: q2.unitPrice,
        quoteAmount: q2.quoteAmount,
        elapsedSecs: q2.elapsedSecs,
      },
    },
  };
}

export async function readExitBoardSnapshot(timeoutMs = 6500): Promise<ExitBoardSnapshot> {
  try {
    const server = new rpc.Server(DEPLOYMENT.rpcUrl);
    const now = Math.floor(Date.now() / 1000);

    const [configResult, stateResult, priceOutcome] = await withTimeout(
      Promise.all([
        simulateRead(server, DEPLOYMENT.contracts.priceAdapter, "get_config"),
        simulateRead(server, DEPLOYMENT.contracts.sluiceSettlement, "get_protocol_state"),
        simulateRead(server, DEPLOYMENT.contracts.priceAdapter, "get_price")
          .then((data) => ({ ok: true as const, data }))
          .catch((err: unknown) => ({
            ok: false as const,
            error: err instanceof Error ? err.message : String(err),
          })),
      ]),
      timeoutMs,
      "Soroban RPC read",
    );

    const rawConfig = (configResult ?? {}) as Record<string, unknown>;
    const oracleConfig: OracleConfigSnapshot = {
      reflector: toStringVal(rawConfig.reflector, DEPLOYMENT.contracts.reflectorOracle),
      reflectorAsset: toStringVal(rawConfig.reflector_asset, DEPLOYMENT.feeds.reflectorAsset),
      chainlinkProxy: toStringVal(rawConfig.chainlink_proxy, DEPLOYMENT.contracts.chainlinkProxy),
      maxStaleness: toNumber(rawConfig.max_staleness, 90_000),
      maxDeviationBps: toNumber(rawConfig.max_deviation_bps, 150),
      weekendMode: Boolean(rawConfig.weekend_mode),
      weekendHaircutBps: toNumber(rawConfig.weekend_haircut_bps, 50),
    };

    const rawState = (stateResult ?? {}) as Record<string, unknown>;
    const protocolState: ProtocolStateSnapshot = {
      status: parseProtocolStatus(rawState.status),
      recordedRwaBalance: toBigIntString(rawState.recorded_rwa_balance),
      actualRwaBalance: toBigIntString(rawState.actual_rwa_balance),
      deficit: toBigIntString(rawState.deficit),
      orderCount: toNumber(rawState.order_count, 0),
      allowlistEnabled: Boolean(rawState.allowlist_enabled),
      lastTripAt: toNumber(rawState.last_trip_at, 0),
    };

    let oraclePrice: OraclePriceSnapshot | null = null;
    let oracleHealth: OracleHealthLabel = "Healthy";
    let oracleErrorReason: string | null = null;

    if (priceOutcome.ok && priceOutcome.data) {
      const p = priceOutcome.data as Record<string, unknown>;
      oraclePrice = {
        price: toBigIntString(p.price),
        basePrice: toBigIntString(p.base_price),
        reflectorPrice: toBigIntString(p.reflector_price),
        chainlinkPrice: toBigIntString(p.chainlink_price),
        deviationBps: toNumber(p.deviation_bps),
        timestamp: toNumber(p.timestamp),
        weekendMode: Boolean(p.weekend_mode),
      };
      const ageSecs = Math.max(0, now - oraclePrice.timestamp);
      if (
        ageSecs > oracleConfig.maxStaleness ||
        oraclePrice.deviationBps > oracleConfig.maxDeviationBps
      ) {
        oracleHealth = "Degraded";
        oracleErrorReason =
          ageSecs > oracleConfig.maxStaleness
            ? `Feed age ${ageSecs}s exceeds ${oracleConfig.maxStaleness}s limit`
            : `Spread ${oraclePrice.deviationBps} bps exceeds ${oracleConfig.maxDeviationBps} bps limit`;
      }
    } else if (!priceOutcome.ok) {
      const code = extractContractErrorCode(priceOutcome.error);
      oracleHealth = "Degraded";
      oracleErrorReason =
        (code !== null && PRICE_ERROR_LABELS[code]) ||
        "Dual-oracle quote temporarily unavailable";
    }

    // Fetch up to the latest 16 orders in descending order.
    const count = Math.min(protocolState.orderCount, 16);
    const orderIds: number[] = [];
    for (let id = protocolState.orderCount; id >= Math.max(1, protocolState.orderCount - count + 1); id--) {
      orderIds.push(id);
    }

    const fetchedOrders = await withTimeout(
      Promise.all(
        orderIds.map(async (id) => {
          try {
            const raw = (await simulateRead(
              server,
              DEPLOYMENT.contracts.sluiceSettlement,
              "get_order",
              [nativeToScVal(BigInt(id), { type: "u64" })],
            )) as Record<string, unknown> | null;
            if (!raw) return null;
            return {
              orderId: toNumber(raw.order_id, id),
              seller: toStringVal(raw.seller),
              rwaAmount: toBigIntString(raw.rwa_amount),
              createdAt: toNumber(raw.created_at),
              durationSecs: toNumber(raw.duration_secs, 3600),
              startBps: toNumber(raw.start_bps, 9950),
              floorBps: toNumber(raw.floor_bps, 9200),
              status: parseOrderStatus(raw.status),
            } satisfies ExitOrderSnapshot;
          } catch {
            return null;
          }
        }),
      ),
      timeoutMs,
      "Soroban order reads",
    );

    const orders = fetchedOrders.filter((o): o is ExitOrderSnapshot => o !== null);

    // Fetch live on-chain current_price quotes for Open orders when oracle is healthy.
    const quotes: Record<number, QuoteSnapshot> = {};
    if (oracleHealth === "Healthy") {
      const openOrders = orders.filter((o) => o.status === "Open");
      await Promise.all(
        openOrders.map(async (order) => {
          try {
            const rawQuote = (await simulateRead(
              server,
              DEPLOYMENT.contracts.sluiceSettlement,
              "current_price",
              [nativeToScVal(BigInt(order.orderId), { type: "u64" })],
            )) as Record<string, unknown> | null;
            if (rawQuote) {
              quotes[order.orderId] = {
                orderId: toNumber(rawQuote.order_id, order.orderId),
                oraclePrice: toBigIntString(rawQuote.oracle_price),
                discountBps: toNumber(rawQuote.discount_bps, order.floorBps),
                unitPrice: toBigIntString(rawQuote.unit_price),
                quoteAmount: toBigIntString(rawQuote.quote_amount),
                elapsedSecs: toNumber(rawQuote.elapsed_secs),
              };
            }
          } catch {
            // Fallback to local deterministic formula below if a single quote call fails.
          }
        }),
      );
    }

    return {
      dataSource: "live",
      fallbackReason: null,
      fetchedAt: now,
      oracleHealth,
      oracleErrorReason,
      oraclePrice,
      oracleConfig,
      protocolState,
      orders,
      quotes,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Soroban RPC unreachable";
    return buildDemoSeedSnapshot(message);
  }
}
