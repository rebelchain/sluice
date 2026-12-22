# Demo script (2 to 2.5 minutes)

Structured walkthrough for live judge presentation and Phase 6 Remotion demo video capture (`../sluice-demo`) across all four routes (`/`, `/app`, `/judge`, `/stats`).

## Pre-flight check

- Open the live production deployment at https://sluice-fawn.vercel.app (or run locally via `cd apps/web && npm run build && npx next start -p 3000` with `JUDGE_*` Testnet keys in `apps/web/.env.local`).
- Verify `/stats` (https://sluice-fawn.vercel.app/stats) shows `Active — Reserves Verified`, `Actual Vault Balance == Owed to Sellers`, and `Live Deficit: 0.0000`.

## Segment 1: 24/7 instant RWA exit vs. thin AMMs (`/` - 0:00 to 0:35)

1. Open https://sluice-fawn.vercel.app at `1440x900`. Point to the **TESTNET · P30** nav badge and `Active — Reserves Verified` status pill.
2. State the core dilemma: `$3.5B-$4.9B` in RWAs are trapped between slow `T+1-T+3` issuer wires and `-10.3%` daily slippage on thin `$8.7M` Aquarius pools (peaking on evenings and weekends, where Meridian 2026 shows `>40%` of Spiko redemptions happen).
3. Point to the **Empirical Benchmark** sea-mist callout: exiting `100,000 USDY` on Aquarius loses `$11,862` (`-10.3%`), whereas Sluice Dutch Auction starts at `0.50%` discount (`-$578`, `9950 bps`), saving `~$11,284` per `$100k` exit with `$0` parked USDC.
4. Briefly highlight the 1-to-1 **Problem -> Solution** grid (Just-In-Time Dutch Auction `0.5% -> 8.0%`, Dual-Oracle Price Guard preventing `$10.2M-$10.97M` YieldBlox-style manipulation, and 2-Layer Clawback Safety Lock for `$537.86M` Ondo USDY-style regulated assets) and the **Who It Is For** strip.

## Segment 2: 24/7 Live Exit Desk and dual-oracle guard (`/app` - 0:35 to 1:05)

1. Navigate to `/app` (`Exit Desk`).
2. Point to the **Dual-Oracle Health Strip** with the explicit transparency label `Testnet Oracle Feed: USDC/USD (Reflector + Chainlink)`, showing Reflector SEP-40 (14dp -> 7dp), Chainlink Proxy (18dp -> 7dp), cross-oracle spread (`<= 150 bps`), and feed age (`<= 90,000s`).
3. Click an order row on the left to inspect the **Dutch Auction Inspector**: highlight **Current Exit Discount (`0.50%` to `8.00%`)** with `XXXX bps` sub-label, explain that competing LPs stop the auction early while `8.00%` (`9200 bps`) is the hard seller protection floor, and point to the `max_quote_amount` (+0.25% buffer) surplus-refund notice.
4. Point to the sea-mist callout below the oracle strip inviting judges without Testnet `mockUSDY` to run the zero-wallet live tour on `/judge`.

## Segment 3: One-Click Live Testnet Tour (`/judge` - 1:05 to 2:00)

1. Navigate to `/judge` (`Judge Tour`, 100% zero-wallet, self-healing backend).
2. Click **Run on Testnet** on **Stage 01 - Instant Exit (`fill_exit()`)**: show 1-tx atomic settlement where buyer USDC goes straight to seller, contract USDC balance stays `$0`, and a live Stellar Expert tx link appears.
3. Click **Run on Testnet** on **Stage 02 - Issuer Pulls Back Asset (`SAC clawback`)**: `sluice-issuer` pulls `2.0000 mockUSDY` directly from the contract vault on Layer 1 without calling the contract, creating `Actual Vault Balance < Owed to Sellers`.
4. Click **Run on Testnet** on **Stage 03 - Auto-Freeze Safety Lock (`reconcile_and_trip()`)**: locks the protocol in 1 block, triggers the global red **Protocol Frozen** banner with exact deficit (`2.0000 mockUSDY`), and confirms the RED control rejecting new `open_exit()` calls with `ProtocolFrozen (#2)`.
5. Click **Run on Testnet** on **Stage 04 - Cover Deficit & Reopen (`resume_after_reconciliation()`)**: issuer replenishes the exact shortfall via SAC `mint`, then admin reopens the protocol only after `Actual Vault Balance` returns to 100% of `Owed to Sellers`.

## Segment 4: Proof of Reserves and verified contracts (`/stats` - 2:00 to 2:25)

1. Navigate to `/stats` (`Reserves`).
2. Confirm **Actual Vault Balance (`actual_rwa_balance`) == Owed to Sellers (`recorded_rwa_balance`)**, **Live Deficit == 0.0000**, and **Circuit Breaker == Active**, alongside the permissionless `Reconcile Reserves` action.
3. Scroll to the **Verified Contract Registry** (`deployments/testnet.json`) showing all six live Stellar Testnet contract IDs with 1-click Copy and Stellar Expert Explorer links.
