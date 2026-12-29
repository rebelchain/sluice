// What the "How it works" scene shows at a given second. Pure, so that it can be tested and
// recorded: the component only draws what sceneAt() returns.
import { demoSeed } from "@/demo/seed";
import { formatStroops } from "@/lib/format";
import { computeDutchAuctionQuote } from "@/lib/stellar";

// The figures are those of the example order in the seed, never live values.
const SEED = demoSeed(0);
const ORDER = SEED.orders.find((o) => o.status === "Open")!;
const ORACLE = SEED.oraclePrice!.price;
const QUOTE = computeDutchAuctionQuote(ORDER, ORACLE, SEED.fetchedAt);

export const OWED = BigInt(ORDER.rwaAmount);
const CLAWED = (OWED * 2n) / 10n;
const START_PCT = (10_000 - ORDER.startBps) / 100;
export const FLOOR_PCT = (10_000 - ORDER.floorBps) / 100;
const ACCEPT_PCT = (10_000 - QUOTE.discountBps) / 100;

const amount = (raw: bigint) => formatStroops(raw, 2);
export const EXAMPLE_AMOUNT = amount(OWED);
export const EXAMPLE_RECEIVE = formatStroops(QUOTE.quoteAmount, 4);

export const SCENE_STEPS = [
  { title: "Open an exit", text: `You lock ${EXAMPLE_AMOUNT} mockUSDY in the vault.`, seconds: 4 },
  { title: "The price moves", text: "It drops slowly until a buyer accepts.", seconds: 4.5 },
  { title: "One swap", text: "USDC goes straight to you in the same transaction.", seconds: 4.5 },
  { title: "The vault locks", text: "If the issuer takes tokens back, trading stops.", seconds: 5.5 },
] as const;

export const SCENE_LENGTH = SCENE_STEPS.reduce((sum, step) => sum + step.seconds, 0);

export function stepStart(step: number): number {
  return SCENE_STEPS.slice(0, step).reduce((sum, s) => sum + s.seconds, 0);
}

/** The last moment of a step, for visitors who asked for no motion. */
export function stepEnd(step: number): number {
  return stepStart(step) + SCENE_STEPS[step].seconds - 0.05;
}

/** Sizes in pixels, by the width of the stage. The stylesheet reads the same numbers. */
export const SCENE_LAYOUT = {
  narrowBelow: 700,
  wide: {
    height: 520,
    centreY: 276,
    sideShare: 0.14, // seller and buyer stand this share of the width from the edges
    sidePx: 0,
    vaultHalf: 98,
    usdcY: 116, // below the centre, where the USDC leaves the buyer
    usdcDrop: 74, // how far the USDC path bows further down
    tokenHalfWidth: 65,
    tokenHalfHeight: 23,
    priceY: 86,
    issuerY: 50,
  },
  narrow: {
    height: 470,
    centreY: 228,
    sideShare: 0,
    sidePx: 52,
    vaultHalf: 62,
    usdcY: 96,
    usdcDrop: 54,
    tokenHalfWidth: 50,
    tokenHalfHeight: 17,
    priceY: 80,
    issuerY: 52,
  },
} as const;

export interface SceneState {
  step: number;
  /** 0 to 1 within the step. */
  progress: number;
  vault: {
    held: bigint;
    owed: bigint;
    level: number;
    value: string;
    note: string;
    /** 0 is open, 1 is shut behind the lock. */
    lock: number;
    /** The clawed token is drawn above the vault while it leaves. */
    under: boolean;
  };
  price: { opacity: number; discountPct: number; usdc: string };
  /** mockUSDY on its way: seller to vault, vault to buyer, or vault to issuer. */
  rwa: { opacity: number; toVault: number; toBuyer: number; toIssuer: number; amount: string };
  /** USDC on its way from the buyer (0) to the seller (1), on a path below the vault. */
  usdc: { opacity: number; progress: number; amount: string };
  opacity: { seller: number; buyer: number; issuer: number; lane: number; usdcLane: number; clawLane: number };
  hot: { seller: boolean; buyer: boolean };
  note: { seller: string; sellerPaid: boolean; buyer: string; issuer: string };
  caption: string;
}

const clamp = (x: number) => Math.min(1, Math.max(0, x));

/** Eased 0 to 1 while u goes from a to b. */
function ramp(u: number, a: number, b: number): number {
  const x = clamp((u - a) / (b - a));
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

/** The contract's own arithmetic, with the discount rounded to whole basis points. */
function priceAt(discountPct: number): string {
  const bps = BigInt(10_000 - Math.round(discountPct * 100));
  const unit = (BigInt(ORACLE) * bps) / 10_000n;
  return formatStroops((OWED * unit) / 10_000_000n, 4);
}

export function sceneAt(seconds: number): SceneState {
  const t = Math.min(SCENE_LENGTH - 0.001, Math.max(0, seconds));
  let step = SCENE_STEPS.length - 1;
  while (t < stepStart(step)) step -= 1;
  const u = t - stepStart(step);

  const scene: SceneState = {
    step,
    progress: clamp(u / SCENE_STEPS[step].seconds),
    vault: { held: OWED, owed: OWED, level: 1, value: amount(OWED), note: "locked", lock: 0, under: false },
    price: { opacity: 0, discountPct: ACCEPT_PCT, usdc: priceAt(ACCEPT_PCT) },
    rwa: { opacity: 0, toVault: 0, toBuyer: 0, toIssuer: 0, amount: amount(OWED) },
    usdc: { opacity: 0, progress: 0, amount: EXAMPLE_RECEIVE },
    opacity: { seller: 1, buyer: 1, issuer: 0, lane: 1, usdcLane: 0, clawLane: 0 },
    hot: { seller: false, buyer: false },
    note: { seller: "waits for a buyer", sellerPaid: false, buyer: "", issuer: "can take tokens back" },
    caption: "",
  };
  const { vault, price, rwa, usdc, opacity, hot, note } = scene;

  if (step === 0) {
    const arrived = u > 2.3;
    vault.held = arrived ? OWED : 0n;
    vault.owed = vault.held;
    vault.level = ramp(u, 2.2, 3);
    vault.value = arrived ? amount(OWED) : "";
    vault.note = arrived ? "locked" : "empty";
    rwa.opacity = u < 2.35 ? ramp(u, 0.1, 0.5) : 0;
    rwa.toVault = ramp(u, 0.7, 2.3);
    opacity.buyer = 0.45;
    hot.seller = true;
    note.seller = u < 0.7 ? `has ${amount(OWED)} mockUSDY` : "waits for a buyer";
    scene.caption = "Lock your tokens. No bank hours.";
  } else if (step === 1) {
    const discount = START_PCT + (ACCEPT_PCT - START_PCT) * clamp((u - 0.4) / 2.7);
    price.opacity = ramp(u, 0, 0.4);
    price.discountPct = discount;
    price.usdc = priceAt(discount);
    opacity.buyer = 0.45 + 0.55 * ramp(u, 3, 3.5);
    hot.buyer = u > 3.2;
    note.buyer = u > 3.2 ? "takes it" : "";
    scene.caption =
      u < 3.2 ? "The discount grows a little every second." : `A buyer accepts ${EXAMPLE_RECEIVE} USDC.`;
  } else if (step === 2) {
    const paid = u > 2.9;
    const move = ramp(u, 0.8, 2.9);
    const leaving = 1 - ramp(u, 3.2, 3.6);
    price.opacity = 1 - ramp(u, 0, 0.4);
    rwa.toVault = 1;
    rwa.toBuyer = move;
    rwa.opacity = move <= 0 ? 0 : leaving;
    usdc.progress = move;
    usdc.opacity = u < 0.4 ? 0 : u < 3.2 ? ramp(u, 0.3, 0.7) : leaving;
    // The tokens leave the vault and the debt leaves with them, in the same transaction.
    vault.held = u < 1.15 ? OWED : 0n;
    vault.owed = vault.held;
    vault.level = 1 - ramp(u, 0.8, 1.5);
    vault.value = amount(vault.held);
    vault.note = vault.held > 0n ? "locked" : "nothing left";
    opacity.usdcLane = ramp(u, 0, 0.5);
    hot.seller = paid;
    hot.buyer = u < 3.6;
    note.seller = paid ? `+${EXAMPLE_RECEIVE} USDC` : "waits for a buyer";
    note.sellerPaid = paid;
    note.buyer = paid ? `+${amount(OWED)} mockUSDY` : `pays ${EXAMPLE_RECEIVE}`;
    scene.caption = paid
      ? "Done in about 5 seconds. The USDC never sat in the vault."
      : "Both sides move in one transaction.";
  } else {
    const fade = ramp(u, 0, 0.5);
    vault.held = u < 1.2 ? OWED : OWED - CLAWED;
    vault.level = 1 - 0.2 * ramp(u, 1, 1.6);
    vault.value = amount(vault.held);
    vault.note = `of ${amount(OWED)} owed`;
    vault.lock = ramp(u, 3, 3.6);
    vault.under = u > 0.9 && u < 2.9;
    rwa.amount = amount(CLAWED);
    rwa.toVault = 1; // it starts inside the vault
    rwa.toIssuer = ramp(u, 1, 2.3);
    rwa.opacity = u < 0.9 ? 0 : u < 2.5 ? 1 : 1 - ramp(u, 2.5, 2.9);
    opacity.seller = 1 - 0.7 * fade;
    opacity.buyer = 1 - 0.7 * fade;
    opacity.lane = 0.25;
    opacity.issuer = ramp(u, 0.1, 0.6);
    opacity.clawLane = ramp(u, 0.3, 0.8);
    note.seller = "";
    note.issuer = u > 2.3 ? `took ${amount(CLAWED)} back` : "can take tokens back";
    scene.caption =
      u < 1
        ? "Another order is waiting."
        : u < 2.3
        ? `The issuer takes ${amount(CLAWED)} out of the vault.`
        : u < 3.2
          ? "It now holds less than it owes."
          : "Locked. It reopens only at 100%.";
  }
  return scene;
}

/** Where the centre of the USDC chip is, on a stage of this width. */
export function usdcPoint(progress: number, width: number): { x: number; y: number } {
  const layout = width < SCENE_LAYOUT.narrowBelow ? SCENE_LAYOUT.narrow : SCENE_LAYOUT.wide;
  const side = layout.sidePx + layout.sideShare * width;
  return {
    x: width / 2 + (width / 2 - side) * (1 - 2 * progress),
    y: layout.centreY + layout.usdcY + layout.usdcDrop * 2 * progress * (1 - progress),
  };
}
