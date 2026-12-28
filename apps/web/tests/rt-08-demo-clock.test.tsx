// RT-08 (INV-DEMO-1): with the demo flag on, the snapshot does not depend on the clock or the
// network, and the clock that ticks in the components is the demo clock.
import type { ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ExitBoardSnapshot } from "@/lib/stellar";
import { cutNetwork, setDemoFlag } from "./helpers";

const CLOCK_A = new Date("2026-03-01T08:00:00Z");
const CLOCK_B = new Date("2027-11-20T23:15:42Z");

// The server renderer skips effects. These wrappers only record what the component asks React to
// do, so that its own effect can run here without a browser.
const recorded = vi.hoisted(() => ({
  effects: [] as Array<() => void | (() => void)>,
  updates: [] as unknown[],
}));

vi.mock("react", async (importOriginal) => {
  const react = await importOriginal<typeof import("react")>();
  return {
    ...react,
    useEffect: (effect: () => void | (() => void)) => {
      recorded.effects.push(effect);
    },
    useState: (initial: unknown) => {
      const [value] = react.useState(initial);
      return [value, (next: unknown) => recorded.updates.push(next)];
    },
  };
});

let fetchSpy: ReturnType<typeof cutNetwork>;

beforeEach(() => {
  recorded.effects.length = 0;
  recorded.updates.length = 0;
  vi.useFakeTimers();
  fetchSpy = cutNetwork();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

async function snapshotAt(clock: Date): Promise<ExitBoardSnapshot> {
  vi.setSystemTime(clock);
  const { readExitBoardSnapshot } = await import("@/lib/stellar");
  return readExitBoardSnapshot(1000);
}

async function tickOf(name: "ExitBoardClient" | "StatsClient", clock: Date) {
  const initialSnapshot = await snapshotAt(clock);
  const { WalletProvider } = await import("@/components/WalletProvider");
  const Component: ComponentType<{ initialSnapshot: ExitBoardSnapshot }> =
    name === "ExitBoardClient"
      ? (await import("@/components/ExitBoardClient")).ExitBoardClient
      : (await import("@/components/StatsClient")).StatsClient;

  renderToStaticMarkup(
    <WalletProvider>
      <Component initialSnapshot={initialSnapshot} />
    </WalletProvider>,
  );
  recorded.effects.forEach((effect) => effect());
  vi.advanceTimersByTime(3000);
  return { shown: initialSnapshot.fetchedAt, ticks: [...recorded.updates] };
}

describe("RT-08 INV-DEMO-1: demo mode is the same on every run", () => {
  it("returns an identical snapshot on two different clocks", async () => {
    setDemoFlag("1");
    const a = await snapshotAt(CLOCK_A);
    const b = await snapshotAt(CLOCK_B);
    expect(b).toEqual(a);
  });

  it("reads the snapshot without a network call", async () => {
    setDemoFlag("1");
    await snapshotAt(CLOCK_A);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it.each(["ExitBoardClient", "StatsClient"] as const)(
    "%s ticks on the demo clock",
    async (name) => {
      setDemoFlag("1");
      const { shown, ticks } = await tickOf(name, CLOCK_B);
      expect(ticks).toEqual([shown, shown, shown]);

      // The tick must be frozen, not merely equal to the wall clock at load time.
      expect(shown).not.toBe(Math.floor(CLOCK_B.getTime() / 1000));
    },
  );

  it("refuses a wallet transaction before any network call", async () => {
    setDemoFlag("1");
    vi.setSystemTime(CLOCK_A);
    const { DEPLOYMENT } = await import("@/lib/stellar");
    const { submitReconcileReserves } = await import("@/lib/stellar-tx");
    const signTransaction = vi.fn(async (xdr: string) => xdr);
    await submitReconcileReserves({
      caller: DEPLOYMENT.accounts.holder,
      signTransaction,
    }).catch(() => undefined);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(signTransaction).not.toHaveBeenCalled();
  });

  it("control: without the flag the snapshot still tries Testnet first", async () => {
    setDemoFlag(undefined);
    const snapshot = await snapshotAt(CLOCK_A);
    expect(fetchSpy).toHaveBeenCalled();
    expect(snapshot.fetchedAt).toBe(Math.floor(CLOCK_A.getTime() / 1000));
  });
});
