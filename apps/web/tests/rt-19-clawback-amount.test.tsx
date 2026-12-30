// RT-19 (INV-UI-8): stage 02 says what the issuer took, not how the vault changed over the whole
// stage. Before the clawback the server may open an order or reopen a frozen protocol.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { answerFromTestnet, setDemoFlag } from "./helpers";
import { openJudgeTour } from "./judge-tour";

const hooks = vi.hoisted(() => ({ values: [] as unknown[], next: 0 }));
vi.mock("react", async (importOriginal) => {
  const { statefulReact } = await import("./judge-tour");
  return statefulReact(await importOriginal<typeof import("react")>(), hooks);
});

beforeEach(() => setDemoFlag(undefined));

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function state(status: "Active" | "Frozen", vault: number, owed: number) {
  const stroops = (amount: number) => String(amount * 10_000_000);
  return {
    status,
    actualRwaBalance: stroops(vault),
    recordedRwaBalance: stroops(owed),
    deficit: stroops(Math.max(0, owed - vault)),
    orderCount: 1,
    openOrderIds: [1],
    oraclePrice: null,
  };
}

const CASES = [
  {
    name: "the server opened an order in an empty vault first",
    before: state("Active", 0, 0),
    after: state("Active", 3, 5),
    bar: "Vault holds 5.00 → 3.00 Owed to sellers 5.00 Missing 2.00",
  },
  {
    name: "an order was already open",
    before: state("Active", 5, 5),
    after: state("Active", 3, 5),
    bar: "Vault holds 5.00 → 3.00 Owed to sellers 5.00 Missing 2.00",
  },
  {
    name: "the vault was already short",
    before: state("Active", 3, 5),
    after: state("Active", 1, 5),
    bar: "Vault holds 3.00 → 1.00 Owed to sellers 5.00 Missing 4.00",
  },
  {
    name: "the server reopened a frozen protocol first",
    before: state("Frozen", 3, 5),
    after: state("Active", 3, 5),
    bar: "Vault holds 5.00 → 3.00 Owed to sellers 5.00 Missing 2.00",
  },
];

describe("RT-19 INV-UI-8: stage 02 states what the issuer took", () => {
  it.each(CASES)("$name", async ({ before, after, bar }) => {
    await answerFromTestnet();
    const tour = await openJudgeTour(hooks);
    const reply = { ok: true, mode: "live", beforeState: before, afterState: after };
    vi.stubGlobal("fetch", vi.fn(async () => Response.json(reply)));

    await tour.run("02");

    expect(tour.text(), "the amount the issuer took is misstated").toContain(
      "The issuer took 2.00 mockUSDY",
    );
    expect(tour.partText("judge-state-bar"), "the vault figure is misstated").toBe(
      `Status Active ${bar}`,
    );
  });
});
