// RT-13 (INV-UI-5): the "How it works" scene never says more than the contract does. The USDC
// never enters the vault, the price the buyer takes is the example quote of the seed, and the
// vault locks only once it holds less than it owes.
import { describe, expect, it } from "vitest";
import { formatStroops } from "@/lib/format";
import { buildDemoSeedSnapshot } from "@/lib/stellar";
import { SCENE_LAYOUT, SCENE_LENGTH, sceneAt, stepEnd, usdcPoint } from "@/components/scene";

const EVERY_FRAME = Array.from({ length: Math.ceil(SCENE_LENGTH * 60) }, (_, i) => i / 60);

/** Stage widths of a phone, a tablet, a small laptop and a desktop. */
const WIDTHS = [342, 672, 944, 1100];

const example = buildDemoSeedSnapshot("example");
const order = example.orders.find((o) => o.status === "Open")!;
const quote = example.quotes[order.orderId];

describe("RT-13 INV-UI-5: the scene matches what the contract does", () => {
  it("keeps the USDC outside the vault at every moment", () => {
    for (const width of WIDTHS) {
      const layout = width < SCENE_LAYOUT.narrowBelow ? SCENE_LAYOUT.narrow : SCENE_LAYOUT.wide;
      let seen = 0;
      for (const t of EVERY_FRAME) {
        const { usdc } = sceneAt(t);
        if (usdc.opacity === 0) continue;
        seen += 1;
        const { x, y } = usdcPoint(usdc.progress, width);
        const inside =
          Math.abs(x - width / 2) < layout.vaultHalf + layout.tokenHalfWidth &&
          Math.abs(y - layout.centreY) < layout.vaultHalf + layout.tokenHalfHeight;
        expect(inside, `USDC is inside the vault at ${t.toFixed(2)} s, width ${width}`).toBe(false);
      }
      expect(seen).toBeGreaterThan(60);
    }
  });

  it("shows the seed's example quote at the moment the buyer accepts it", () => {
    const accepted = EVERY_FRAME.map(sceneAt).find((s) => s.note.buyer === "takes it")!;
    expect(accepted.price.usdc).toBe(formatStroops(quote.quoteAmount, 4));
    expect(accepted.price.discountPct).toBeCloseTo((10_000 - quote.discountBps) / 100, 10);
    expect(sceneAt(stepEnd(2)).note.seller).toBe(`+${formatStroops(quote.quoteAmount, 4)} USDC`);
  });

  it("locks the vault only after it holds less than it owes", () => {
    for (const t of EVERY_FRAME) {
      const { vault } = sceneAt(t);
      if (vault.lock > 0) {
        expect(vault.held < vault.owed, `the vault is locking while whole at ${t.toFixed(2)} s`).toBe(true);
      }
    }
    const end = sceneAt(SCENE_LENGTH);
    expect(end.vault.lock).toBe(1);
    expect([formatStroops(end.vault.held, 2), formatStroops(end.vault.owed, 2)]).toEqual(["8.00", "10.00"]);
  });

  it("takes the clawed tokens out of the vault, not from a bystander", () => {
    const leaving = EVERY_FRAME.map(sceneAt).filter((s) => s.step === 3 && s.rwa.opacity > 0);
    expect(leaving.length).toBeGreaterThan(60);
    // toVault 1 and toBuyer 0 is the centre of the vault; toIssuer then lifts the chip.
    for (const { rwa } of leaving) expect([rwa.toVault, rwa.toBuyer]).toEqual([1, 0]);
  });
});
