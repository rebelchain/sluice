import type { ReactNode } from "react";
import { prerender } from "react-dom/static";
import { nativeToScVal, type rpc, type xdr } from "@stellar/stellar-sdk";
import { vi } from "vitest";

/** The JSON-RPC client of the Stellar SDK sends every request through fetch. */
export function cutNetwork() {
  const fetchSpy = vi.fn(async () => {
    throw new Error("network is off in this test");
  });
  vi.stubGlobal("fetch", fetchSpy);
  return fetchSpy;
}

/** The flag is read when a module loads, so every test starts from fresh modules. */
export function setDemoFlag(value: "1" | undefined) {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_DEMO_SEED", value);
}

/** Text a visitor can read, without tags. */
export function visibleText(html: string): string {
  return html
    .replace(/<!--.*?-->/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");
}

/** Answers like Testnet: the network is replaced, the reader that parses it is not. */
export async function answerFromTestnet({
  priceFails = false,
  status = 0,
  recorded = 70_000_000n,
  actual = 70_000_000n,
  deviationBps = 3,
} = {}) {
  const sdk = await import("@stellar/stellar-sdk");
  const now = BigInt(Math.floor(Date.now() / 1000));
  const replies: Record<string, unknown> = {
    get_config: { max_staleness: 90_000n, max_deviation_bps: 150 },
    get_protocol_state: {
      status,
      recorded_rwa_balance: recorded,
      actual_rwa_balance: actual,
      deficit: recorded > actual ? recorded - actual : 0n,
      order_count: 0n,
    },
    get_price: {
      price: 10_001_230n,
      base_price: 10_001_230n,
      reflector_price: 10_001_230n,
      chainlink_price: 10_001_230n,
      deviation_bps: deviationBps,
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

/** The markup of the element with this data-testid, or "" when there is none. */
export function elementByTestId(html: string, testId: string): string {
  const at = html.indexOf(`data-testid="${testId}"`);
  if (at < 0) return "";
  const start = html.lastIndexOf("<", at);
  const tag = /^<([a-z0-9]+)/.exec(html.slice(start))![1];
  const edges = new RegExp(`<${tag}[\\s>]|</${tag}>`, "g");
  edges.lastIndex = start;
  let depth = 0;
  for (let edge = edges.exec(html); edge; edge = edges.exec(html)) {
    depth += edge[0].startsWith("</") ? -1 : 1;
    if (depth === 0) return html.slice(start, edges.lastIndex);
  }
  throw new Error(`element ${testId} is not closed`);
}

/** The page once every part that waits for Testnet has arrived. */
export async function wholePage(page: ReactNode): Promise<string> {
  const { prelude } = await prerender(page);
  return new Response(prelude).text();
}
