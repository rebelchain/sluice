// RT-09 (INV-DEMO-2): the landing page never shows a cached value without a visible label.
import { nativeToScVal, rpc, type xdr } from "@stellar/stellar-sdk";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cutNetwork, setDemoFlag, visibleText } from "./helpers";

const CACHED = "Simulated / Cached";
const DEMO = "Demo Mode — Simulated";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

async function landingText(): Promise<string> {
  const { default: HomePage } = await import("@/app/page");
  return visibleText(renderToStaticMarkup(await HomePage()));
}

/** Answers like Testnet: the network is replaced, the reader that parses it is not. */
async function answerFromTestnet({ priceFails = false } = {}) {
  const sdk = await import("@stellar/stellar-sdk");
  const now = BigInt(Math.floor(Date.now() / 1000));
  const replies: Record<string, unknown> = {
    get_config: { max_staleness: 90_000n, max_deviation_bps: 150 },
    get_protocol_state: {
      status: 0,
      recorded_rwa_balance: 70_000_000n,
      actual_rwa_balance: 70_000_000n,
      deficit: 0n,
      order_count: 0n,
    },
    get_price: {
      price: 10_001_230n,
      base_price: 10_001_230n,
      reflector_price: 10_001_230n,
      chainlink_price: 10_001_230n,
      deviation_bps: 3,
      timestamp: now,
      weekend_mode: false,
    },
  };
  vi.spyOn(sdk.rpc.Server.prototype, "simulateTransaction").mockImplementation(async (tx) => {
    const raw = Buffer.from(tx.toXDR(), "base64").toString("latin1");
    const method = Object.keys(replies).find((name) => raw.includes(name));
    if (!method) throw new Error("unexpected contract call");
    if (method === "get_price" && priceFails) {
      return { error: "HostError: Error(Contract, #5)" } as rpc.Api.SimulateTransactionErrorResponse;
    }
    const retval: xdr.ScVal = nativeToScVal(replies[method]);
    return { transactionData: {}, result: { retval, auth: [] } } as unknown as
      rpc.Api.SimulateTransactionSuccessResponse;
  });
}

describe("RT-09 INV-DEMO-2: cached values on / are labelled", () => {
  it("labels the status and the reference price when the RPC is down", async () => {
    setDemoFlag(undefined);
    cutNetwork();
    const text = await landingText();
    expect(text).toContain("Ref $0.99992 · 1 bps"); // the cached values are on screen
    expect(text).toContain(`Active — Reserves Verified ${CACHED}`);
    expect(text).toContain(`Ref $0.99992 · 1 bps ${CACHED}`);
  });

  it("labels the placeholder price when only the oracle read fails", async () => {
    setDemoFlag(undefined);
    await answerFromTestnet({ priceFails: true });
    const text = await landingText();
    expect(text).toContain("Ref $0.99990 · 0 bps");
    expect(text).toContain(`Ref $0.99990 · 0 bps ${CACHED}`);
    expect(text).not.toContain(`Active — Reserves Verified ${CACHED}`); // this one is live
  });

  it("uses the demo label when the demo flag is on", async () => {
    setDemoFlag("1");
    cutNetwork();
    const text = await landingText();
    expect(text).toContain(`Active — Reserves Verified ${DEMO}`);
    expect(text).toContain(`Ref $0.99992 · 1 bps ${DEMO}`);
  });

  it("control: live values carry no label", async () => {
    setDemoFlag(undefined);
    await answerFromTestnet();
    const text = await landingText();
    expect(text).toContain("Ref $1.00012 · 3 bps");
    expect(text).not.toContain(CACHED);
    expect(text).not.toContain(DEMO);
  });
});
