# Demo script (2 to 2.5 minutes)

Structured walkthrough for live judge presentation and Phase 6 demo video capture across all four routes (`/`, `/app`, `/judge`, `/stats`).

## Pre-flight check

- Open the live production deployment at https://sluice-fawn.vercel.app (or run locally via `cd apps/web && npm run build && npx next start -p 3000` with `JUDGE_*` Testnet keys in `apps/web/.env.local`).
- Verify `/stats` (https://sluice-fawn.vercel.app/stats) shows `Active — Reserves Verified` and `Live Deficit: 0.0000` before starting.

## Segment 1: The weekend RWA problem (`/` — 0:00 to 0:30)

1. Open `/` at `1440x900`. Point to the **TESTNET · P30** nav badge and `Active — Reserves Verified` chip.
2. Highlight the **Empirical Benchmark** sea-mist callout: exiting `100,000 USDY` on Aquarius weekend AMM loses `$11,862` (`-10.3%` price impact), whereas Sluice Dutch Auction starts at `99.50%` (`-$578`), saving `~$11,284` per `$100k` exit.
3. Scroll briefly past the **Live Stellar Testnet Telemetry** strip (`USDC/USD` reference, `0 bps` spread, `100.00%` reserves ratio) and the **Architecture** diagram showing 1-tx atomic direct settlement and the 2-layer SAC clawback guard.

## Segment 2: Live Exit Desk and dual-oracle guard (`/app` — 0:30 to 1:00)

1. Navigate to `/app` via the floating pill nav (`Exit Desk`).
2. Point to the **Dual-Oracle Health Strip** with the explicit label `Testnet Oracle Feed: USDC/USD (Reflector + Chainlink)`, showing Reflector SEP-40 (14dp -> 7dp), Chainlink Proxy (18dp -> 7dp), cross-oracle spread (`<= 150 bps`), and feed age (`<= 90,000s`).
3. Click an open order card (`01`) on the left to trigger the **Dutch Auction Inspector** on the right: show the live `9950 -> 9200 bps` SVG decay curve, exact `unit_price`, and the `max_quote_amount` (+0.25% buffer) surplus-refund callout that keeps Soroban auth-trees deterministic during live decay.
4. Note that inspecting orders and oracle health requires zero wallet; Stellar Wallets Kit opens only when signing `open_exit` or `fill_exit`.

## Segment 3: One-Click Live Testnet Tour (`/judge` — 1:00 to 2:00)

1. Navigate to `/judge` (`Judge Tour`, 100% zero-wallet).
2. Click **Run on Testnet** on **Stage 01 (`1-Tx Atomic Dutch Auction Fill`)**: show the live state diff and Stellar Expert tx link proving atomic USDC-to-seller + mockUSDY-to-LP settlement.
3. Click **Run on Testnet** on **Stage 02 (`L1 Issuer SAC Clawback`)**: `sluice-issuer` claws back `2.0000 mockUSDY` directly from `sluice-settlement` escrow on Layer 1 without calling the contract, creating an `actual < recorded` shortfall.
4. Click **Run on Testnet** on **Stage 03 (`Permissionless Circuit Breaker`)**: `sluice-lp` calls `reconcile_and_trip()`, flipping the global red **Protocol Frozen** banner with exact deficit (`2.0000 mockUSDY`) and logging the RED control proving new `open_exit()` calls are rejected with `ProtocolFrozen (#2)`.
5. Click **Run on Testnet** on **Stage 04 (`Solvency-Gated Recovery`)**: issuer replenishes the exact shortfall via SAC `mint`, then admin calls `resume_after_reconciliation()`, restoring `Active` status and `0.0000` deficit.

## Segment 4: Proof of Reserves and verified contracts (`/stats` — 2:00 to 2:25)

1. Navigate to `/stats` (`Reserves`).
2. Confirm **Actual SAC Balance == Recorded Liability**, **Live Deficit == 0.0000**, and **Circuit Breaker == Active**, alongside the permissionless `reconcile_and_trip()` action.
3. Scroll to the **Verified Contract Registry** (`deployments/testnet.json`) showing all six live Stellar Testnet contract IDs with 1-click Copy and Stellar Expert Explorer links.
