// RT-16 (INV-UI-7): the exit desk counts a finished order as finished, quotes no price for it, and
// never writes a gap between the two price sources as "0 bps" when there is a price.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ExitBoardSnapshot, OrderStatusLabel } from "@/lib/stellar";
import { answerFromTestnet, elementByTestId, setDemoFlag, visibleText, wholePage } from "./helpers";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

/** The exit desk for the seed snapshot, with these orders, newest first. */
async function deskWith(statuses: OrderStatusLabel[], change?: (s: ExitBoardSnapshot) => void) {
  setDemoFlag("1");
  const { readExitBoardSnapshot } = await import("@/lib/stellar");
  const snapshot = await readExitBoardSnapshot(1000);
  const [seed] = snapshot.orders;
  snapshot.orders = statuses.map((status, i) => ({ ...seed, orderId: statuses.length - i, status }));
  change?.(snapshot);
  const { WalletProvider } = await import("@/components/WalletProvider");
  const { ExitBoardClient } = await import("@/components/ExitBoardClient");
  return renderToStaticMarkup(
    createElement(WalletProvider, null, createElement(ExitBoardClient, { initialSnapshot: snapshot })),
  );
}

const textOf = (html: string, testId: string) => visibleText(elementByTestId(html, testId)).trim();

describe("RT-16 INV-UI-7: the exit desk", () => {
  it("counts only open orders as open, and the rest as done", async () => {
    const text = visibleText(await deskWith(["Open", "Filled", "Cancelled"]));
    expect(text, "a finished order is counted as open").toContain("Open now (1)");
    expect(text).toContain("Done (2)");
    expect(text).not.toContain("Active Orders");
  });

  it("lists a finished order with its amount and status, and no price", async () => {
    const html = await deskWith(["Open", "Filled"]);
    const open = textOf(html, "app-order-row-2");
    const done = textOf(html, "app-order-row-1");
    expect(done).toContain("10.00 mockUSDY");
    expect(done).toContain("Filled");
    expect(done, "a finished order shows a price").not.toMatch(/USDC|quote|\d\.\d{4}|off/i);
    expect(open).toMatch(/\d\.\d{4}/);
  });

  it("shows no price, curve or buy button for a finished order", async () => {
    const html = await deskWith(["Filled"]);
    const panel = elementByTestId(html, "app-auction-inspector");
    expect(panel, "the selected order is not shown").not.toBe("");
    expect(panel, "a finished order still has a price curve").not.toContain('role="img" aria-label="');
    expect(visibleText(panel)).not.toMatch(/USDC|Pay now|quote/i);
    expect(panel).not.toContain('data-testid="app-fill-exit-btn"');
  });

  it("control: an open order has its price, curve and buy button", async () => {
    const panel = elementByTestId(await deskWith(["Open"]), "app-auction-inspector");
    expect(panel).toContain('role="img" aria-label="');
    expect(visibleText(panel)).toContain("USDC");
    expect(panel).toContain('data-testid="app-fill-exit-btn"');
  });

  it("writes a gap stored as 0 as under 1 bps", async () => {
    const html = await deskWith(["Open"], (s) => {
      s.oraclePrice = { ...s.oraclePrice!, deviationBps: 0 };
    });
    expect(textOf(html, "oracle-spread-bps"), "a gap below 1 bps reads as none").toBe("under 1 bps");
  });

  it("writes it the same way on the home page", async () => {
    setDemoFlag(undefined);
    await answerFromTestnet({ deviationBps: 0 });
    const { default: HomePage } = await import("@/app/page");
    const text = visibleText(await wholePage(createElement(HomePage)));
    expect(text, "a gap below 1 bps reads as none").toContain("Ref $1.00012 · under 1 bps");
  });
});
