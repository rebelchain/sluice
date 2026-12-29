// RT-09 (INV-DEMO-2): the landing page never shows a cached value without a visible label.
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { answerFromTestnet, cutNetwork, setDemoFlag, visibleText } from "./helpers";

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

describe("RT-09 INV-DEMO-2: cached values on / are labelled", () => {
  it("labels the status and the reference price when the RPC is down", async () => {
    setDemoFlag(undefined);
    cutNetwork();
    const text = await landingText();
    expect(text).toContain("Ref $0.99992 · 1 bps"); // the cached values are on screen
    expect(text).toContain(`Reserves Verified ${CACHED}`);
    expect(text).toContain("Last known values: the vault holds 10.00 and owes 10.00 mockUSDY.");
    expect(text).not.toContain("Right now");
    expect(text).toContain(`Ref $0.99992 · 1 bps ${CACHED}`);
  });

  it("labels the placeholder price when only the oracle read fails", async () => {
    setDemoFlag(undefined);
    await answerFromTestnet({ priceFails: true });
    const text = await landingText();
    expect(text).toContain("Ref $0.99990 · 0 bps");
    expect(text).toContain(`Ref $0.99990 · 0 bps ${CACHED}`);
    expect(text).not.toContain(`Reserves Verified ${CACHED}`); // this one is live
  });

  it("uses the demo label when the demo flag is on", async () => {
    setDemoFlag("1");
    cutNetwork();
    const text = await landingText();
    expect(text).toContain(`Reserves Verified ${DEMO}`);
    expect(text).toContain(`Ref $0.99992 · 1 bps ${DEMO}`);
  });

  it("control: live values carry no label", async () => {
    setDemoFlag(undefined);
    await answerFromTestnet();
    const text = await landingText();
    expect(text).toContain("Ref $1.00012 · 3 bps");
    expect(text).toContain("Right now the vault holds 7.00 and owes 7.00 mockUSDY.");
    expect(text).not.toContain(CACHED);
    expect(text).not.toContain(DEMO);
  });
});
