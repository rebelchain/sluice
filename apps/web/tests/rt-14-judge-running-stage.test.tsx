// RT-14: while a live stage runs, /judge names the stage that is really running, and a failure
// stays on the stage that failed.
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

const FAILURE = "Testnet rejected the clawback";

/** A tour whose /api/judge/run answers only when the test says so. */
async function heldTour() {
  await answerFromTestnet();
  const tour = await openJudgeTour(hooks);
  let reply: (response: Response) => void = () => {};
  vi.stubGlobal(
    "fetch",
    vi.fn(() => new Promise<Response>((resolve) => (reply = resolve))),
  );
  const fail = async () => {
    reply(Response.json({ ok: false, error: FAILURE }, { status: 500 }));
    await vi.waitFor(() => expect(tour.html()).not.toContain("Executing Stage"));
  };
  return { tour, fail };
}

describe("RT-14: /judge while a live stage runs", () => {
  it("names the running stage even when another stage is selected", async () => {
    const { tour } = await heldTour();
    tour.start("01");
    expect(tour.partText("judge-run-btn-01")).toBe("Executing Stage 01 on Testnet…");
    tour.select("03");
    expect(tour.partText("judge-run-btn-03")).toBe("Executing Stage 01 on Testnet…");
  });

  it("shows a failure on the stage that failed, not on the one being looked at", async () => {
    const { tour, fail } = await heldTour();
    tour.select("02");
    tour.start("02");
    tour.select("01");
    await fail();
    expect(tour.text()).not.toContain(FAILURE);
    tour.select("02");
    expect(tour.text()).toContain(FAILURE);
  });

  it("keeps the failure until that stage is run again", async () => {
    const { tour, fail } = await heldTour();
    tour.select("02");
    tour.start("02");
    await fail();
    tour.select("01");
    tour.select("02");
    expect(tour.text()).toContain(FAILURE);
    tour.start("02");
    expect(tour.text()).not.toContain(FAILURE);
  });
});
