// RT-12 (INV-UI-3): a simulated stage on /judge starts from the result of the one before, the
// deficit is what is owed minus what is there, and only a short vault freezes the protocol.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { answerFromTestnet, cutNetwork, setDemoFlag } from "./helpers";
import { openJudgeTour } from "./judge-tour";

const hooks = vi.hoisted(() => ({ values: [] as unknown[], next: 0 }));
vi.mock("react", async (importOriginal) => {
  const { statefulReact } = await import("./judge-tour");
  return statefulReact(await importOriginal<typeof import("react")>(), hooks);
});

beforeEach(() => setDemoFlag("1"));

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

type Tour = Awaited<ReturnType<typeof openJudgeTour>>;

function expectScreen(tour: Tour, status: "Active" | "Frozen", actual: string, deficit: string) {
  expect(tour.partText("judge-state-bar")).toBe(
    `Status ${status} Actual Vault ${actual} actual_rwa_balance ` +
      `Owed to Sellers 10.00 recorded_rwa_balance Deficit ${deficit}`,
  );
  const badge =
    status === "Frozen"
      ? "Protocol Frozen"
      : deficit === "0.00"
        ? "Active — Reserves Verified"
        : "Reserve Mismatch";
  expect(tour.partText("judge-protocol-status")).toBe(badge);
  expect(tour.part("banner-protocol-frozen") !== "").toBe(status === "Frozen");
}

async function demoTour() {
  cutNetwork();
  return openJudgeTour(hooks);
}

describe("RT-12 INV-UI-3: simulated stages build on each other", () => {
  it("walks 01 to 04: short by 2, frozen, then covered and active", async () => {
    const tour = await demoTour();
    await tour.run("01");
    expectScreen(tour, "Active", "10.00", "0.00");
    await tour.run("02");
    expectScreen(tour, "Active", "8.00", "2.00");
    await tour.run("03");
    expectScreen(tour, "Frozen", "8.00", "2.00");
    expect(tour.partText("judge-result")).toContain("Active → Frozen");
    await tour.run("04");
    expectScreen(tour, "Active", "10.00", "0.00");
    expect(tour.partText("judge-result")).toContain("8.0000 → 10.0000");
  });

  it("does not freeze or change anything when nothing is short", async () => {
    const tour = await demoTour();
    await tour.run("03");
    expectScreen(tour, "Active", "10.00", "0.00");
    await tour.run("04");
    expectScreen(tour, "Active", "10.00", "0.00");
  });

  it("adds up a repeated clawback and keeps a frozen protocol frozen", async () => {
    const tour = await demoTour();
    await tour.run("02");
    await tour.run("02");
    expectScreen(tour, "Active", "6.00", "4.00");
    await tour.run("03");
    await tour.run("02");
    expectScreen(tour, "Frozen", "4.00", "6.00");
  });

  it("lets a live result and a refresh replace a simulated one", async () => {
    setDemoFlag(undefined);
    await answerFromTestnet();
    const state = {
      status: "Active",
      actualRwaBalance: "90000000",
      recordedRwaBalance: "90000000",
      deficit: "0",
      orderCount: 0,
      openOrderIds: [],
      oraclePrice: null,
    };
    const replies = [
      { ok: false, fallbackAllowed: true, error: "no keys" },
      { ok: true, mode: "live", beforeState: state, afterState: state },
      { ok: false, fallbackAllowed: true, error: "no keys" },
    ];
    vi.stubGlobal("fetch", vi.fn(async () => Response.json(replies.shift())));
    const tour = await openJudgeTour(hooks);

    await tour.run("02");
    expect(tour.partText("judge-state-bar")).toContain("Actual Vault 5.00");
    expect(tour.partText("judge-state-source")).toBe("Simulated / Cached");
    await tour.run("01");
    expect(tour.partText("judge-state-bar")).toContain("Actual Vault 9.00");
    expect(tour.partText("judge-state-source")).toBe("");
    await tour.run("02");
    expect(tour.partText("judge-state-bar")).toContain("Actual Vault 7.00");
    await tour.sync();
    expect(tour.partText("judge-state-bar")).toContain("Actual Vault 7.00 actual_rwa_balance Owed to Sellers 7.00");
    expect(tour.partText("judge-state-source")).toBe("");
  });
});
