// RT-11 (INV-UI-2): /judge never shows a value that did not come from Testnet without a label.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { answerFromTestnet, cutNetwork, setDemoFlag } from "./helpers";
import { openJudgeTour } from "./judge-tour";

const hooks = vi.hoisted(() => ({ values: [] as unknown[], next: 0 }));
vi.mock("react", async (importOriginal) => {
  const { statefulReact } = await import("./judge-tour");
  return statefulReact(await importOriginal<typeof import("react")>(), hooks);
});

const CACHED = "Simulated / Cached";
const DEMO = "Demo Mode — Simulated";

beforeEach(() => setDemoFlag(undefined));

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

type Tour = Awaited<ReturnType<typeof openJudgeTour>>;

function expectLabelled(tour: Tour, label: string) {
  expect(tour.text()).toContain(`Reserves Verified ${label}`);
  expect(tour.partText("judge-state-source")).toBe(label);
}

function expectUnlabelled(tour: Tour) {
  expect(tour.text()).not.toContain(CACHED);
  expect(tour.text()).not.toContain(DEMO);
}

describe("RT-11 INV-UI-2: cached values on /judge are labelled", () => {
  it("labels the values when the RPC is down", async () => {
    cutNetwork();
    const tour = await openJudgeTour(hooks);
    expect(tour.partText("judge-state-bar")).toContain("Actual Vault 10.00"); // cached values
    expectLabelled(tour, CACHED);
  });

  it("labels the values after a refresh that could not reach the RPC", async () => {
    await answerFromTestnet();
    const tour = await openJudgeTour(hooks);
    vi.restoreAllMocks();
    cutNetwork();
    await tour.sync();
    expect(tour.partText("judge-state-bar")).toContain("Actual Vault 10.00");
    expectLabelled(tour, CACHED);
  });

  it("drops the label once a refresh reads Testnet again", async () => {
    cutNetwork();
    const tour = await openJudgeTour(hooks);
    vi.unstubAllGlobals();
    await answerFromTestnet();
    await tour.sync();
    expect(tour.partText("judge-state-bar")).toContain("Actual Vault 7.00");
    expectUnlabelled(tour);
  });

  it("uses the demo label when the demo flag is on", async () => {
    setDemoFlag("1");
    cutNetwork();
    const tour = await openJudgeTour(hooks);
    expectLabelled(tour, DEMO);
  });

  it("control: live values carry no label", async () => {
    await answerFromTestnet();
    const tour = await openJudgeTour(hooks);
    expect(tour.partText("judge-state-bar")).toContain("Actual Vault 7.00");
    expectUnlabelled(tour);
  });
});
