// RT-15 (INV-UI-6): the home page is sent without waiting for Testnet. While the reads are still
// out, the headline is on screen and no vault or price figure is.
import { createElement, type ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { prerender } from "react-dom/static";
import { afterEach, describe, expect, it, vi } from "vitest";
import { setDemoFlag, visibleText } from "./helpers";

/** Far below the 6.5 s the reader waits before it gives up on the network. */
const FIRST_PAINT_MS = 1500;

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

/** What React can send after `ms`; whatever still waits for data is left as its placeholder. */
async function sentWithin(ms: number): Promise<string> {
  const { default: HomePage } = await import("@/app/page");
  const cutOff = new AbortController();
  const timer = setTimeout(() => cutOff.abort(), ms);
  const { prelude } = await prerender(createElement(HomePage), {
    signal: cutOff.signal,
    onError: () => {},
  });
  clearTimeout(timer);
  return visibleText(await new Response(prelude).text());
}

describe("RT-15 INV-UI-6: / does not wait for Testnet", () => {
  it("sends the headline, and no figure, while the network never answers", async () => {
    setDemoFlag(undefined);
    vi.stubGlobal("fetch", vi.fn(() => new Promise<never>(() => {})));
    const text = await sentWithin(FIRST_PAINT_MS);
    expect(text, "the headline is held back until Testnet answers").toContain("USDC in 5 seconds,");
    expect(text).toContain("Reading the vault on Stellar Testnet…");
    expect(text).not.toMatch(/(Right now|Last known values:) the vault holds/);
    expect(text).not.toMatch(/Ref \$\d/);
  }, 20_000);
});

/** The other pages, as the server sends them before the reading is in. */
const WAITING_PAGES = [
  ["/app", "ExitBoardClient", "The price drops"],
  ["/stats", "StatsClient", "What the vault holds,"],
  ["/judge", "JudgeTourClient", "Break the vault."],
] as const;

describe.each(WAITING_PAGES)("RT-15 INV-UI-6: %s does not wait for Testnet", (_route, name, headline) => {
  it("shows the headline, no figure and no reserve claim while the reading is out", async () => {
    setDemoFlag(undefined);
    const { WalletProvider } = await import("@/components/WalletProvider");
    const module: Record<string, ComponentType<{ pending: Promise<never> }>> = await import(
      `../src/components/${name}.tsx`
    );
    const pending = new Promise<never>(() => {});
    const html = renderToStaticMarkup(
      createElement(WalletProvider, null, createElement(module[name], { pending })),
    );
    // Fixed wording on /judge that holds a number: it says what a stage does, not what was read.
    const text = visibleText(html).replace("2.00 mockUSDY leaves the vault", "").replaceAll(/\$0(?!\.\d)/g, "");
    expect(text).toContain(headline);
    expect(text).toContain("Reading Stellar Testnet…");
    expect(text, "a figure is shown before any reading").not.toMatch(/\d\.\d{2}|\$\d/);
    expect(text).not.toMatch(/Reserves Verified|Reserve Mismatch|Protocol Frozen|In agreement/);
  });
});

