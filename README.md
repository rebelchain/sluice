# Sluice

24/7 instant real-world asset (RWA) exit engine (`T+0` in 5 seconds) and Stellar Asset Contract (SAC) clawback safety lock on Stellar Soroban (Protocol 30).

## Live demo and judge quickstart

- **Live App:** [https://sluice-fawn.vercel.app](https://sluice-fawn.vercel.app)
- **One-Click Live Testnet Tour (Zero Wallet):** [https://sluice-fawn.vercel.app/judge](https://sluice-fawn.vercel.app/judge)
- **Demo Video (2m10s):** [https://youtu.be/YN8mNa0HR9g](https://youtu.be/YN8mNa0HR9g)
- **24/7 Live Exit Desk:** [https://sluice-fawn.vercel.app/app](https://sluice-fawn.vercel.app/app)
- **Proof of Reserves & Telemetry:** [https://sluice-fawn.vercel.app/stats](https://sluice-fawn.vercel.app/stats)
- **Research & Evidence Repo:** [https://github.com/rebelchain/sluice-research](https://github.com/rebelchain/sluice-research)

Judges do not need a Stellar wallet or Testnet balance to test Sluice. Open https://sluice-fawn.vercel.app/judge and click **Run on Testnet** across Stages `01` to `04` to execute live, self-healing Protocol 30 transactions and inspect real Stellar Expert receipts.

![Sluice 24/7 Instant RWA Exit UI](docs/assets/sluice-preview.png)

## The problem

Institutional RWA holders on Stellar ($3.5B-$4.9B market) face a daily exit trap. Primary issuer redemptions settle on `T+1` to `T+3` bank wires, while instant exits on shallow Stellar DEX pools such as Aquarius inflict a `-10.3%` price impact (`-$11,862` slippage loss on a `100,000 USDY` exit). The root cause is structural: constant-product AMMs force liquidity providers to park idle capital 24/7, leaving only `$8.7M` in thin pool depth. This crunch peaks during evenings and weekends, when Meridian 2026 data shows over `40%` of Spiko tokenized T-bill redemptions occur.

Thin spot pools also create an oracle failure mode. As demonstrated by the `$10.2M-$10.97M` YieldBlox oracle incident in February 2026, pricing RWA liquidations from a single shallow market allows one transaction to distort the reference price and drain escrow value.

Finally, regulated Stellar RWAs such as Ondo USDY (`$537.86M` market cap, `AUTH_REVOCABLE` and `AUTH_CLAWBACK_ENABLED`) allow the asset issuer to execute a Layer-1 SAC `clawback` directly out of a smart contract without calling any contract method. Standard DeFi vaults assume internal accounting matches real token balances, so they continue settling orders against missing reserves (`Actual Vault Balance < Owed to Sellers`).

> **Primary Market Research & Evidence Pack:** Every market figure above—including the live Dec 17 Aquarius `-10.3%` (`-$11,862`) swap quote, Stellar Horizon Mainnet asset-flag audits (`revocable` / `clawback_enabled`), and Meridian 2026 redemption data—is backed by 9 live screenshots and 30 primary citations in our standalone evidence repository: **[rebelchain/sluice-research](https://github.com/rebelchain/sluice-research)**.

## The solution

Sluice maps each structural failure mode 1-to-1 onto three Protocol 30 smart-contract pillars across `price-adapter` and `sluice-settlement`:

- **Exit Trap -> Exit Auction (`0.5% -> 8.0%` linear Dutch Auction, `$0` parked USDC):** Sellers escrow RWA tokens into a linear Dutch Auction starting at `0.50%` discount (`9950 bps`, costing `-$578` on `$100k` and saving `~$11,284` vs. Aquarius) down to a hard `8.00%` floor (`9200 bps`). Competing LPs stop the auction early and settle directly in 1 atomic transaction (~5 seconds) with zero idle pool capital.
- **Single-Price Risk -> Price Guard (Reflector + Chainlink):** Normalizes Reflector SEP-40 (`14dp`) and Chainlink Proxy (`18dp`) to `7dp` Stellar stroops and pauses quotes if either feed is older than `90,000s` or diverges by more than `150 bps`.
- **Silent Clawback -> Clawback Lock (`Actual Vault Balance >= Owed to Sellers`):** Inline solvency checks block mutations on any deficit (`ReserveDeficitDetected`), and permissionless `reconcile_and_trip()` freezes the protocol in 1 block (`ProtocolFrozen #2`) until reserves return to 100%.

## Who it is for

| Persona | Core need | How Sluice serves them |
| :--- | :--- | :--- |
| **Exit Sellers** | Tokenized RWA holders needing USDC in 5 seconds, 24/7 | Exit immediately at `0.5%-8.0%` discount without waiting `T+1-T+3` for bank rails or losing `-10.3%` in thin AMMs |
| **Instant Buyers / Solvers** | Market makers and institutional LPs | Capture Dutch Auction spreads atomically in 1 transaction with `$0` parked USDC and zero impermanent loss |
| **RWA Issuers & Compliance Teams** | Secondary market liquidity without compliance compromise | Offer 24/7 secondary exits while preserving full L1 SAC clawback authority and on-chain Proof of Reserves |

## How it works

1. **Quote.** `price-adapter` validates dual-oracle consensus across Reflector and Chainlink and returns a single `7dp` reference price (or halts quotes on staleness/spread violations).
2. **Escrow.** A seller calls `open_exit(seller, rwa_amount, duration_secs)` on `sluice-settlement`, locking `mockUSDY` into the vault and incrementing `Owed to Sellers` (`recorded_rwa_balance`).
3. **Settle.** A buyer calls `fill_exit(order_id, taker, max_quote_amount)` in 1 atomic transaction. Because linear Dutch Auction prices decay between transaction simulation and ledger inclusion, authorizing an exact moving USDC transfer would invalidate the Soroban sub-invocation auth tree (`a280c3b`); authorizing `max_quote_amount` (computed with a `+0.25%` cap buffer) keeps the signed auth tree valid while the contract pulls up to that cap, forwards the exact ledger-time `quote_amount` to the seller, refunds the unused USDC surplus to the taker, and delivers `mockUSDY` in the same block.
4. **Guard.** Every mutation checks real SAC balance against `recorded_rwa_balance`. After an L1 issuer `clawback`, anyone can call `reconcile_and_trip()` to freeze the protocol until the deficit is replenished and `resume_after_reconciliation()` proves 100% vault solvency on-chain.

```mermaid
flowchart LR
  seller["Seller (USDY)"] -->|"open_exit"| settlement["sluice-settlement (Dutch Auction 0.5% to 8.0%, $0 parked USDC)"]
  lp["LP / Solver (USDC, 1-tx atomic)"] -->|"fill_exit"| settlement
  settlement -->|"exact USDC"| seller
  settlement -->|"USDY + surplus refund"| lp
  oracles["Reflector + Chainlink"] --> adapter["price-adapter (Dual-Oracle Guard)"]
  adapter -->|"7dp consensus price"| settlement
  clawback["Issuer SAC Clawback"] --> check{"Actual Vault < Owed?"}
  check -->|"Yes (reconcile_and_trip)"| frozen["AUTO-FREEZE (Frozen)"]
  frozen -->|"replenish + resume"| reopen["Deficit Covered -> Active"]
```

Full sequence diagram & contract internals: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

> Invariant: `Actual Vault Balance (actual_rwa_balance) >= Owed to Sellers (recorded_rwa_balance)` must hold for the protocol to remain `Active`.

## Verified Testnet proofs

All contract IDs and baseline E2E receipts below come directly from [deployments/testnet.json](deployments/testnet.json) on Stellar Testnet (`Test SDF Network ; September 2015`).

### Contracts

| Contract | Role | Testnet Contract ID | Explorer |
| :--- | :--- | :--- | :--- |
| `sluice-settlement` | Dutch Auction vault and 2-layer SAC clawback safety lock | `CAKYUOXK5FEBEWSDYMZ6CE46KHRJZLBMSAZNYLQVEPNEIP3REJKTWJTQ` | [View](https://stellar.expert/explorer/testnet/contract/CAKYUOXK5FEBEWSDYMZ6CE46KHRJZLBMSAZNYLQVEPNEIP3REJKTWJTQ) |
| `price-adapter` | Dual-oracle normalizer (14dp/18dp -> 7dp) + staleness/spread guards | `CAN5HGSP4IDZYSCC7IWPP4ERZMWQETISNJB7BVQOBVEZQWOAK3WUV62F` | [View](https://stellar.expert/explorer/testnet/contract/CAN5HGSP4IDZYSCC7IWPP4ERZMWQETISNJB7BVQOBVEZQWOAK3WUV62F) |
| `mockUSDY SAC` | Revocable and clawback-enabled RWA Stellar Asset Contract | `CD4BISUCZEOT57P5QIJDXD754CAUVZ33XNVH6OMGFXUCR7VKOHKF4OZC` | [View](https://stellar.expert/explorer/testnet/contract/CD4BISUCZEOT57P5QIJDXD754CAUVZ33XNVH6OMGFXUCR7VKOHKF4OZC) |
| `USDC SAC` | Classic Stellar Testnet USDC settlement asset | `CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA` | [View](https://stellar.expert/explorer/testnet/contract/CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA) |
| `Reflector SEP-40` | Primary decentralized Stellar oracle feed (14 decimals) | `CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63` | [View](https://stellar.expert/explorer/testnet/contract/CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63) |
| `Chainlink Proxy` | Cross-validation reference oracle feed (18 decimals) | `CBUF6IADAWPWIDWRTHJNINKXHG2UTIQ6TU2F2HRAXWAI7OT3KJPKK6O4` | [View](https://stellar.expert/explorer/testnet/contract/CBUF6IADAWPWIDWRTHJNINKXHG2UTIQ6TU2F2HRAXWAI7OT3KJPKK6O4) |

### Live E2E Testnet proof receipts

| Stage | On-chain action | Verified Testnet Tx Hash |
| :--- | :--- | :--- |
| 1 | `open_exit` (Order #1) | [`6e8f85d6...15785466`](https://stellar.expert/explorer/testnet/tx/6e8f85d61a9cf9055c9ee204d6fe0a34a669571c38f61362627e478015785466) |
| 2 | `fill_exit` (1-tx atomic fill, Order #1) | [`94542370...5a9f0436`](https://stellar.expert/explorer/testnet/tx/9454237094dd0b6a4dd77d2bc792c6f62af501c4d1b6180b6c37577f5a9f0436) |
| 3 | `open_exit` (Order #2 for clawback proof) | [`d84da541...d86f97b6`](https://stellar.expert/explorer/testnet/tx/d84da5414a76d0df7ee783edc3be268a41ad5db18f4325e50466e857d86f97b6) |
| 4 | Issuer L1 SAC `clawback` (2 mockUSDY) | [`ebe14de8...56bb7360`](https://stellar.expert/explorer/testnet/tx/ebe14de86419ad213b7169f0624d19e7e167e4efb7a95091a5d9cccc56bb7360) |
| 5 | Permissionless `reconcile_and_trip` -> `Frozen` | [`59a8d393...214f4998`](https://stellar.expert/explorer/testnet/tx/59a8d393093bb00237aa099c2be8aa9960cc126035d32be43d3459fa214f4998) |
| 6 | Issuer SAC `mint` (replenish exact deficit) | [`15451a55...e84f7f58`](https://stellar.expert/explorer/testnet/tx/15451a555686f6bc14664db029b2cd37ed268c4bc212436d82f91ab4e84f7f58) |
| 7 | Admin `resume_after_reconciliation` -> `Active` | [`ba425502...e6c6b6a`](https://stellar.expert/explorer/testnet/tx/ba4255029e4a07815b2bf385ae2780deaec44ac37a400f12d13238842e6c6b6a) |
| 8 | Live Vercel `/api/judge/run` atomic `fill_exit` (Order #3) | [`c72aa754...8b5b6037`](https://stellar.expert/explorer/testnet/tx/c72aa754ed526967d8d0e9e6ab7d872d8774b9df2f44e4a8a1c4c7a48b5b6037) |
| 9 | Self-healing auto-recover from `Frozen` + `fill_exit` (Order #4) | [`1be9122f...0949a0b`](https://stellar.expert/explorer/testnet/tx/1be9122f8221c7cde3b6333ebd5c2b96554c33d0c0fd3383dc1b601170949a0b) |

## How to run

### One-command demo start (zero env vars required)

```bash
npm --prefix apps/web ci && npm --prefix apps/web run dev
```

Open `http://localhost:3000`. Booting locally requires **zero environment variables and zero secrets**: `/`, `/app`, and `/stats` read live Stellar Testnet RPC directly, while `/judge` automatically falls back to output explicitly labeled `Simulated / Cached`, with verified Testnet tx receipts. To trigger live pre-funded Testnet transactions with zero wallet setup, open https://sluice-fawn.vercel.app/judge.

### One-command full verification

```bash
bash scripts/verify.sh
```

Runs `cargo test --workspace` (15 Rust unit, negative-control, and invariant tests), verifies Soroban WASM release artifacts (building automatically on fresh clones when `wasm32v1-none` is installed), installs `apps/web` dependencies if absent, runs `npx tsc --noEmit` + `npm run build`, and runs `node scripts/check-hygiene.mjs`.

### Web tests and negative controls

`scripts/verify.sh` does not run these two:

```bash
npm --prefix apps/web ci && npm --prefix apps/web test
```

```bash
bash scripts/negative-controls.sh
```

The first runs 31 web tests (Vitest). The second applies each of the 27 patches in `qa/mutations/` to the contracts or the web app, requires the named test to fail for the stated reason, then reverts the patch and requires it to pass. It needs a clean working tree, `python3`, Rust, and the web dependencies installed. It edits files while it runs, so do not build or test in the same folder at the same time.

### Demo mode (optional, local only)

Set `NEXT_PUBLIC_DEMO_SEED=1` for both `build` and `start` (or for `dev`) to run the app on a fixed clock and seed data with no Testnet reads or transactions. Values are labeled `Demo Mode — Simulated`. The flag is not set on the live site.

### Environment variables (optional, server-only)

See [apps/web/.env.example](apps/web/.env.example). No secrets are committed to this repository and none are required to boot or verify the app locally.

| Variable | Required | Scope | Purpose |
| :--- | :--- | :--- | :--- |
| `JUDGE_ADMIN_SECRET` | Optional | Server-only (`POST /api/judge/run`) | Signs `resume_after_reconciliation` during local live `/judge` runs |
| `JUDGE_ISSUER_SECRET` | Optional | Server-only (`POST /api/judge/run`) | Signs `mockUSDY` SAC `clawback` and deficit `mint` during local live `/judge` runs |
| `JUDGE_HOLDER_SECRET` | Optional | Server-only (`POST /api/judge/run`) | Signs `open_exit` and closed-loop USDC rebalancing during local live `/judge` runs |
| `JUDGE_LP_SECRET` | Optional | Server-only (`POST /api/judge/run`) | Signs `fill_exit` and `reconcile_and_trip` during local live `/judge` runs |

## Honest Status & Limitations

- **100% live on Stellar Testnet:** `price-adapter` and `sluice-settlement` are deployed and verified on Stellar Testnet (`deployments/testnet.json`), all 15 Rust contract tests pass via `cargo test --workspace`, all four UI routes read live Soroban Testnet RPC, and https://sluice-fawn.vercel.app/judge executes real self-healing on-chain transactions.
- **Testnet asset and feed substitutions:** Because Ondo USDY does not publish a live Testnet oracle feed and RedStone is Mainnet-only, Testnet uses a clawback-enabled `mockUSDY` SAC and live Testnet `USDC/USD` feeds (`Reflector SEP-40 + Chainlink Proxy`), explicitly labeled `"Testnet Oracle Feed: USDC/USD (Reflector + Chainlink)"` in `/app` and `/stats`.
- **Local fallback & unaudited scope:** Running `/judge` locally without optional `JUDGE_*` secrets displays output explicitly labeled `Simulated / Cached`. Smart contracts are Testnet-only and have not undergone an external security audit. Automated Solver Bot fills, UI `cancel_exit` controls, and Group B (`auth_required: true`) trustline adapters belong to the v2 Roadmap below. See [docs/LIMITS.md](docs/LIMITS.md) for full technical boundaries.

## Roadmap

1. **Open-Source Reference Solver / Keeper Bot:** Automated 24/7 LP solver monitoring `ExitOpened` Soroban events, quoting against live Reflector + Chainlink prices, and submitting competing `fill_exit` transactions near `0.50%` discount.
2. **Seller Controls v2:** Expose `cancel_exit` directly in the `/app` order inspector and allow sellers to configure custom maximum discount floors per exit order (within protocol safety bounds).
3. **Mainnet RWA NAV Feeds & Group B Institutional Adapters:** Wire Mainnet `price-adapter` to live RWA NAV feeds (Reflector + RedStone/Chainlink) and add issuer-coordinated trustline allowlist adapters for Group B (`auth_required: true`) regulated assets after external security audit.

## Documentation

| Document | Contents |
| :--- | :--- |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | 2-contract Protocol 30 design, dual-oracle normalization, 1-tx atomic fill, 2-layer clawback lock, and `/api/judge/run` relay |
| [docs/SECURITY.md](docs/SECURITY.md) | Threat model, mitigations, auth-tree jitter fix (`a280c3b`), secret isolation, and 15-test Red-Green suite |
| [docs/LIMITS.md](docs/LIMITS.md) | Honest technical boundaries, Testnet oracle feed substitution, asset group scope, and unaudited status |
| [docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md) | Structured 2 to 2.5 minute walkthrough script across `/`, `/app`, `/judge`, and `/stats` |
| [apps/web/ASSETS.md](apps/web/ASSETS.md) | Token, protocol, and brand asset inventory and attribution |
| [AI_USAGE.md](AI_USAGE.md) | AI development disclosure, demo video toolchain, and media honesty attestation |
| [LICENSE](LICENSE) | MIT License |
