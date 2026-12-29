// Single source of demo data. This is the only file that reads the demo flag.
// Next.js inlines NEXT_PUBLIC_* at build time: set NEXT_PUBLIC_DEMO_SEED=1 for build and start.
import testnetManifest from "@deployments/testnet.json";
import type { ExitBoardSnapshot } from "@/lib/stellar";

export const DEMO_MODE = process.env.NEXT_PUBLIC_DEMO_SEED === "1";
export const DEMO_NOW = "2026-12-27T14:00:00Z";

export const now = (): Date => (DEMO_MODE ? new Date(DEMO_NOW) : new Date());
export const nowSecs = (): number => Math.floor(now().getTime() / 1000);

/** Label next to every value that did not come from Testnet. */
export const SIMULATED_LABEL = DEMO_MODE ? "Demo Mode — Simulated" : "Simulated / Cached";
export const DEMO_REASON = "demo mode: fixed clock, no network calls";
export const DEMO_TX_NOTICE = "Demo Mode — Simulated: transactions are turned off.";

/**
 * Seed values mirroring verified Testnet deployment state, placed around the given time.
 * Also shown when the RPC is unreachable; lib/stellar.ts adds the quotes.
 */
export function demoSeed(
  at: number,
): Omit<ExitBoardSnapshot, "dataSource" | "fallbackReason" | "quotes"> {
  const { accounts, contracts, feeds } = testnetManifest;
  return {
    fetchedAt: at,
    oracleHealth: "Healthy",
    oracleErrorReason: null,
    oraclePrice: {
      price: "9999250", // $0.9999250
      basePrice: "9999250",
      reflectorPrice: "9999000",
      chainlinkPrice: "9999500",
      deviationBps: 1,
      timestamp: at - 42,
      weekendMode: false,
    },
    oracleConfig: {
      reflector: contracts.reflectorOracle,
      reflectorAsset: feeds.reflectorAsset,
      chainlinkProxy: contracts.chainlinkProxy,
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
      lastTripAt: at - 3600,
    },
    orders: [
      {
        orderId: 2,
        seller: accounts.holder,
        rwaAmount: "100000000", // 10.0000 mockUSDY
        createdAt: at - 840, // 14 minutes elapsed into a 1-hour auction
        durationSecs: 3600,
        startBps: 9950,
        floorBps: 9200,
        status: "Open",
      },
      {
        orderId: 1,
        seller: accounts.holder,
        rwaAmount: "50000000", // 5.0000 mockUSDY
        createdAt: at - 5400,
        durationSecs: 3600,
        startBps: 9950,
        floorBps: 9200,
        status: "Filled",
      },
    ],
  };
}

/** data-testid of every element that shows seed values. */
export const demoInventory: string[] = [
  "home-protocol-status",
  "home-oracle-ref",
  "home-how-it-works",
  "home-example-vault",
  "app-protocol-status",
  "oracle-health-strip",
  "app-order-row-2",
  "app-order-row-1",
  "app-reserve-summary",
  "app-open-exit-form",
  "app-auction-inspector",
  "stats-protocol-status",
  "stats-por-strip",
  "judge-protocol-status",
  "judge-state-bar",
  "judge-result",
];
