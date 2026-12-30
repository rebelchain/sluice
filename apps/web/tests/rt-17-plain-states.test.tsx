// RT-17 (INV-UI-8): /stats states as "Missing" only what the vault is short of right now, and the
// exit desk writes "No price" in words, with no currency, when the price cannot be read.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ExitBoardSnapshot } from "@/lib/stellar";
import { elementByTestId, setDemoFlag, visibleText } from "./helpers";
import { openPage } from "./open-page";

const hooks = vi.hoisted(() => ({ values: [] as unknown[], next: 0, effects: [] as Array<() => unknown> }));
vi.mock("react", async (importOriginal) => {
  const { pageReact } = await import("./open-page");
  return pageReact(await importOriginal<typeof import("react")>(), hooks);
});
vi.mock("@/components/WalletProvider", async () => (await import("./open-page")).noWallet);

afterEach(() => vi.unstubAllEnvs());

async function snapshotWith(change: (s: ExitBoardSnapshot) => void) {
  setDemoFlag("1");
  const { readExitBoardSnapshot } = await import("@/lib/stellar");
  const snapshot = await readExitBoardSnapshot(1000);
  change(snapshot);
  return snapshot;
}

/** /stats for a frozen protocol whose recorded deficit is still 2.00 mockUSDY. */
async function frozenReserves(actual: string) {
  const snapshot = await snapshotWith((s) => {
    s.protocolState = {
      ...s.protocolState,
      status: "Frozen",
      recordedRwaBalance: "100000000",
      actualRwaBalance: actual,
      deficit: "20000000",
    };
  });
  const { StatsClient } = await import("@/components/StatsClient");
  return renderToStaticMarkup(createElement(StatsClient, { initialSnapshot: snapshot }));
}

describe("RT-17 INV-UI-8: Missing on /stats", () => {
  it("is nothing once the tokens are back, while the protocol is still frozen", async () => {
    const html = await frozenReserves("100000000");
    expect(visibleText(elementByTestId(html, "stats-por-strip")), "tokens that are back are still called missing")
      .toContain("Missing 0.00 mockUSDY");
    expect(visibleText(elementByTestId(html, "banner-protocol-frozen"))).toContain("deficit: 2.0000 mockUSDY");
    expect(visibleText(elementByTestId(html, "stats-protocol-status"))).toContain("Protocol Frozen");
  });

  it("control: is what the vault is short of", async () => {
    const html = await frozenReserves("80000000");
    expect(visibleText(elementByTestId(html, "stats-por-strip"))).toContain("Missing 2.00 mockUSDY");
  });
});

/** The exit desk with one open order and no readable price. */
async function unpricedDesk() {
  const snapshot = await snapshotWith((s) => {
    s.oraclePrice = null;
    s.oracleHealth = "Degraded";
    s.orders = [{ ...s.orders[0], status: "Open" }];
  });
  const { ExitBoardClient } = await import("@/components/ExitBoardClient");
  return openPage(hooks, ExitBoardClient, { initialSnapshot: snapshot });
}

const panelText = (html: string) => visibleText(elementByTestId(html, "app-auction-inspector"));

describe("RT-17 INV-UI-8: the exit desk without a price", () => {
  it("writes No price on the order card, with no dash and no currency", async () => {
    const text = panelText((await unpricedDesk()).html());
    expect(text, "the order card does not say there is no price").toContain("Pay now No price");
    expect(text).not.toMatch(/—|USDC/);
  });

  it("writes it the same way under Sell", async () => {
    const desk = await unpricedDesk();
    const sell = desk.find((el) => el.type === "button" && el.props.children === "Sell");
    // The tabs are built by a helper, so their buttons are in the tree as plain elements.
    expect(sell, "the Sell tab is not found").not.toBeNull();
    (sell!.props.onClick as () => void)();
    const text = panelText(desk.html());
    expect(text, "the preview does not say there is no price").toContain("at once No price");
    expect(text).not.toMatch(/—|USDC/);
  });
});
