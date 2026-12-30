// RT-18 (INV-UI-9): when the reading the page was opened with fails, /app, /stats and /judge read
// the chain once more instead of waiting for ever with their Refresh button off.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { answerFromTestnet, setDemoFlag, visibleText } from "./helpers";
import { openPage, type PageElement } from "./open-page";

const hooks = vi.hoisted(() => ({ values: [] as unknown[], next: 0, effects: [] as Array<() => unknown> }));
vi.mock("react", async (importOriginal) => {
  const { pageReact } = await import("./open-page");
  return pageReact(await importOriginal<typeof import("react")>(), hooks);
});
vi.mock("@/components/WalletProvider", async () => (await import("./open-page")).noWallet);

beforeEach(() => setDemoFlag(undefined));

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

/** One reading asks the contracts three things: config, state and price. */
const CALLS_PER_READ = 3;

/** A reading that fails as it does when the connection drops. Without a handler, nothing happens. */
const dropped = {
  then(_ok: unknown, failed?: (reason: Error) => void) {
    queueMicrotask(() => failed?.(new Error("Connection closed.")));
    return dropped;
  },
} as unknown as Promise<never>;

const PAGES = ["ExitBoardClient", "StatsClient", "JudgeTourClient"] as const;

async function open(name: (typeof PAGES)[number], pending: Promise<unknown>) {
  await answerFromTestnet();
  const sdk = await import("@stellar/stellar-sdk");
  const reads = vi.mocked(sdk.rpc.Server.prototype.simulateTransaction);
  const { Arrive } = await import("@/components/PageParts");
  const module = await import(`../src/components/${name}.tsx`);
  const page = openPage(hooks, module[name], { pending });
  const arrive = page.find((el: PageElement) => el.type === Arrive);
  expect(arrive, "the page does not wait for its reading").not.toBeNull();
  page.mount(arrive!);
  return { page, reads };
}

describe.each(PAGES)("RT-18 INV-UI-9: %s", (name) => {
  it("reads the chain once more when its reading fails", async () => {
    const { page, reads } = await open(name, dropped);
    await vi.waitFor(() =>
      expect(visibleText(page.html()), "the page still waits for a reading that failed").not.toMatch(
        /Reading Stellar Testnet…|Reading…|Syncing…/,
      ),
    );
    expect(visibleText(page.html())).toContain("Reserves Verified");
    expect(reads).toHaveBeenCalledTimes(CALLS_PER_READ);
  });

  it("control: reads nothing more when its reading arrives", async () => {
    setDemoFlag("1");
    const { readExitBoardSnapshot } = await import("@/lib/stellar");
    const snapshot = await readExitBoardSnapshot(1000);
    setDemoFlag(undefined);
    const { page, reads } = await open(name, Promise.resolve(snapshot));
    await vi.waitFor(() => expect(visibleText(page.html())).not.toContain("Reading Stellar Testnet…"));
    expect(reads).not.toHaveBeenCalled();
  });
});
