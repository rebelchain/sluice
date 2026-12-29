// RT-10 (INV-UI-1): "Reserves Verified" and green appear only while the protocol is Active and the
// vault holds at least what it owes.
import { createElement, type ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ExitBoardSnapshot } from "@/lib/stellar";
import { answerFromTestnet, elementByTestId, setDemoFlag, visibleText, wholePage } from "./helpers";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const GREEN = "var(--status-active";

type Route = "/" | "/app" | "/judge" | "/stats";

/** Each page, its status badge, and the other places on it that colour the reserve state. */
const PAGES: Record<Route, { badge: string; others: string[] }> = {
  "/": { badge: "home-protocol-status", others: [] },
  "/app": { badge: "app-protocol-status", others: ["app-reserve-summary"] },
  "/judge": { badge: "judge-protocol-status", others: ["judge-state-bar"] },
  "/stats": { badge: "stats-protocol-status", others: ["stats-por-strip"] },
};

async function render(route: Route): Promise<string> {
  if (route === "/") {
    const { default: HomePage } = await import("@/app/page");
    return wholePage(createElement(HomePage));
  }
  const { readExitBoardSnapshot } = await import("@/lib/stellar");
  const initialSnapshot = await readExitBoardSnapshot(1000);
  const { WalletProvider } = await import("@/components/WalletProvider");
  const Component: ComponentType<{ initialSnapshot: ExitBoardSnapshot }> =
    route === "/app"
      ? (await import("@/components/ExitBoardClient")).ExitBoardClient
      : route === "/judge"
        ? (await import("@/components/JudgeTourClient")).JudgeTourClient
        : (await import("@/components/StatsClient")).StatsClient;
  return renderToStaticMarkup(
    createElement(WalletProvider, null, createElement(Component, { initialSnapshot })),
  );
}

async function pageWith(route: Route, state: Parameters<typeof answerFromTestnet>[0]) {
  setDemoFlag(undefined);
  await answerFromTestnet(state);
  const html = await render(route);
  const { badge, others } = PAGES[route];
  return {
    badge: elementByTestId(html, badge),
    others: others.map((id) => elementByTestId(html, id)),
    badgeText: visibleText(elementByTestId(html, badge)).trim(),
  };
}

describe.each(Object.keys(PAGES) as Route[])("RT-10 INV-UI-1: reserve status on %s", (route) => {
  it("does not call a short vault verified, nor paint it green", async () => {
    const page = await pageWith(route, { status: 0, recorded: 100_000_000n, actual: 80_000_000n });
    expect(page.badgeText).toBe("Reserve Mismatch");
    // A missing element reads as "", which holds no green: it has to be there first.
    for (const part of page.others) expect(part).not.toBe("");
    for (const part of [page.badge, ...page.others]) expect(part).not.toContain(GREEN);
  });

  it("is not green while frozen, even with the balance covered", async () => {
    const page = await pageWith(route, { status: 1 });
    expect(page.badgeText).toBe("Protocol Frozen");
    // A missing element reads as "", which holds no green: it has to be there first.
    for (const part of page.others) expect(part).not.toBe("");
    for (const part of [page.badge, ...page.others]) expect(part).not.toContain(GREEN);
  });

  it("control: active with a covered vault is verified and green", async () => {
    const page = await pageWith(route, {});
    expect(page.badgeText).toBe("Reserves Verified");
    expect(page.badge).toContain(GREEN);
  });
});
