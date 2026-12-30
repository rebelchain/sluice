# Sluice

**Sluice is a Stellar Testnet app where holders of tokenized real-world assets sell them for USDC at any hour, and where trading stops if the vault holds less than it owes.**

It is for people who hold real-world assets (RWAs, such as US Treasury bills issued as tokens) and need cash now, not after a bank wire one to three days later. Selling early on a small exchange pool can cost about a tenth of the value ([measured quote](https://github.com/rebelchain/sluice-research)), and some issuers can also take their tokens back (a "clawback") without asking any contract. Sluice sells through a Dutch auction (the price starts high and drops until someone buys) and checks the vault before every trade.

## Try it

- **Live app:** https://sluice-fawn.vercel.app
- **Live demo, no wallet:** https://sluice-fawn.vercel.app/judge. Click **Run on Testnet**, then follow the button through the four stages:
  1. **Instant exit:** a buyer pays USDC and receives the tokens in one transaction.
  2. **Issuer pulls back:** the issuer takes 2.00 mockUSDY out of the vault, and the page shows **Reserve Mismatch**.
  3. **Safety lock:** one call freezes the protocol, and the page shows **Protocol Frozen**.
  4. **Cover and reopen:** the issuer puts the tokens back, and only then the admin reopens it.
- **Exit desk:** https://sluice-fawn.vercel.app/app and **Reserves:** https://sluice-fawn.vercel.app/stats
- **Video (1m21s):** https://youtu.be/or0wgBY1tVE. Scenes marked "Illustrative" are animation; the app footage is a real Testnet recording of `/judge`.

![Sluice home page: USDC in 5 seconds, not Monday](docs/assets/sluice-preview.png)

## Who it is for

| Who | What they need | What Sluice does |
| :--- | :--- | :--- |
| **Sellers** who hold tokenized assets | USDC now, also at night and on weekends | Lock the tokens and let the price drop from `0.5%` to at most `8.0%` below the reference price until a buyer takes it |
| **Buyers** such as market makers | A discount without leaving money idle | Buy a whole order in one transaction; no USDC has to sit in a pool |
| **Issuers and compliance teams** | A secondary market that keeps their controls | The issuer keeps its clawback right, and anyone can check the reserves on-chain |

## How it works

1. **Check the price.** Two price sources on Stellar, Reflector and Chainlink, must be fresh and close to each other. If not, no price is given.
2. **Lock the tokens.** The seller calls `open_exit`. The tokens move into the Sluice vault, and the contract records that it owes them.
3. **Buy.** The price starts `0.5%` below the reference price and drops over time, down to `8.0%` below. A buyer calls `fill_exit`, and USDC and tokens change hands in one transaction.
4. **Guard the vault.** `open_exit`, `fill_exit` and `cancel_exit` first compare what the vault holds with what it owes. If it holds less, the transaction is rejected. Anyone can then call `reconcile_and_trip()` to freeze the protocol. The admin can reopen it with `resume_after_reconciliation()`, which works only when the vault covers what it owes again.

```mermaid
flowchart LR
  seller["Seller (mockUSDY)"] -->|"open_exit"| settlement["sluice-settlement (vault + Dutch auction)"]
  buyer["Buyer (USDC)"] -->|"fill_exit"| settlement
  settlement -->|"exact USDC"| seller
  settlement -->|"mockUSDY + unused USDC"| buyer
  oracles["Reflector + Chainlink"] --> adapter["price-adapter (price guard)"]
  adapter -->|"reference price"| settlement
  clawback["Issuer clawback"] --> short["Vault holds less than it owes: trades are rejected"]
  short -->|"anyone: reconcile_and_trip"| frozen["Frozen"]
  frozen -->|"cover the shortfall, admin: resume_after_reconciliation"| active["Active"]
```

Full design and contract internals: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## On Stellar Testnet

All IDs and receipts below come from [deployments/testnet.json](deployments/testnet.json) or earlier live runs, on Stellar Testnet (`Test SDF Network ; September 2015`).

### Contracts we wrote

| Contract | Role | Testnet Contract ID | Explorer |
| :--- | :--- | :--- | :--- |
| `sluice-settlement` | Dutch Auction vault and 2-layer SAC clawback safety lock | `CAKYUOXK5FEBEWSDYMZ6CE46KHRJZLBMSAZNYLQVEPNEIP3REJKTWJTQ` | [View](https://stellar.expert/explorer/testnet/contract/CAKYUOXK5FEBEWSDYMZ6CE46KHRJZLBMSAZNYLQVEPNEIP3REJKTWJTQ) |
| `price-adapter` | Dual-oracle normalizer (14dp/18dp -> 7dp) + staleness/spread guards | `CAN5HGSP4IDZYSCC7IWPP4ERZMWQETISNJB7BVQOBVEZQWOAK3WUV62F` | [View](https://stellar.expert/explorer/testnet/contract/CAN5HGSP4IDZYSCC7IWPP4ERZMWQETISNJB7BVQOBVEZQWOAK3WUV62F) |

### What they use

We did not write these. `mockUSDY` is a Stellar Asset Contract (SAC, the contract form of a Stellar token) for a test token that we issue ourselves.

| Contract | Role | Testnet Contract ID | Explorer |
| :--- | :--- | :--- | :--- |
| `mockUSDY SAC` | Our own test token: the issuer can revoke it and take it back | `CD4BISUCZEOT57P5QIJDXD754CAUVZ33XNVH6OMGFXUCR7VKOHKF4OZC` | [View](https://stellar.expert/explorer/testnet/contract/CD4BISUCZEOT57P5QIJDXD754CAUVZ33XNVH6OMGFXUCR7VKOHKF4OZC) |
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

### You need

- **Node.js** `^22.12.0`, `^24.0.0` or `>=26.0.0` (the strictest range in the lockfile), with npm. Checked with Node 24.14.0 and npm 11.9.0.
- **git**.
- Only for the full checks below: **Rust** with the `wasm32v1-none` target, and **python3** for the negative controls. The WASM build step also needs the [Stellar CLI](https://developers.stellar.org/docs/tools/cli) v30 or later, and is skipped without it.

### Start the demo

```bash
git clone https://github.com/rebelchain/sluice.git
```

```bash
cd sluice
```

```bash
npm --prefix apps/web ci && npm --prefix apps/web run dev
```

Open `http://localhost:3000`. No environment variable and no secret is needed.

### What works without environment variables

- `/`, `/app` and `/stats` read live data from Stellar Testnet.
- `/judge` reads live data too. Running a stage shows a result labeled `Simulated / Cached`, with a recorded Testnet transaction; nothing is sent. For real transactions, use the [live demo](https://sluice-fawn.vercel.app/judge).
- Buttons that sign a transaction on `/app` and `/stats` need a Stellar Testnet wallet. Selling needs `mockUSDY` and buying needs Testnet USDC.

### Environment variables (all optional)

Put them in `apps/web/.env.local`; see [apps/web/.env.example](apps/web/.env.example). No secret is committed to this repository.

| Variable | Scope | Purpose |
| :--- | :--- | :--- |
| `JUDGE_ADMIN_SECRET` | Server only (`POST /api/judge/run`) | Signs `resume_after_reconciliation` |
| `JUDGE_ISSUER_SECRET` | Server only (`POST /api/judge/run`) | Signs the `mockUSDY` `clawback` and `mint` |
| `JUDGE_HOLDER_SECRET` | Server only (`POST /api/judge/run`) | Signs `open_exit` and USDC rebalancing |
| `JUDGE_LP_SECRET` | Server only (`POST /api/judge/run`) | Signs `fill_exit` and `reconcile_and_trip` |
| `NEXT_PUBLIC_DEMO_SEED` | Build and browser | Set to `1` for a fixed clock and seed data with no Testnet reads or transactions, labeled `Demo Mode — Simulated`. Set it for `dev`, or for both `build` and `start`. Not set on the live site. |

The four `JUDGE_*` keys are needed together, and only to send real transactions from a local `/judge`.

### Tests

Full verification:

```bash
bash scripts/verify.sh
```

It runs `cargo test --workspace` (15 contract tests), checks the WASM files (or skips that step, see above), installs web dependencies if they are missing, runs `npx tsc --noEmit` and `npm run build`, and runs the repository hygiene check, which needs a network connection.

`scripts/verify.sh` does not run the next two. Web tests (62, Vitest):

```bash
npm --prefix apps/web ci && npm --prefix apps/web test
```

Negative controls (33):

```bash
bash scripts/negative-controls.sh
```

The patches in [qa/mutations/](qa/mutations/README.md) are deliberate damage used to test the tests; none of them is applied to the code. The script needs a clean working tree, `python3`, Rust and the web dependencies. It edits files while it runs, so do not build or test in the same folder at the same time.

## What is real, what is simulated, what is not finished

| Item | State |
| :--- | :--- |
| `price-adapter` and `sluice-settlement` | **Real**, deployed on Stellar Testnet |
| Live demo stages on the live site | **Real** Testnet transactions, signed by the project's own Testnet accounts |
| Data on `/`, `/app`, `/stats`, `/judge` | **Real** Testnet reads. If Testnet does not answer, cached values are shown and labeled `Simulated / Cached` |
| `mockUSDY` | **Stand-in**: our own test token, not Ondo USDY |
| Price feed | **Stand-in**: `USDC/USD` (Reflector + Chainlink), because Ondo USDY has no Testnet feed. The app says `Testnet feed: USDC/USD.` |
| `/judge` on a local run without keys, and demo mode | **Simulated**, and labeled |
| Animation, example vault and exit calculator on the home page | **Examples and estimates**, not live values |
| Cancel button, partial fills, solver bot | **Not finished**: `cancel_exit` exists in the contract but not in the app |
| `USTRY`, `CETES`, `deJAAA`, and assets that need issuer approval for each holder | **Not supported today** |
| Mainnet and external audit | **Not done**: Testnet only, not externally audited |
| Usage limit on `/api/judge/run` | **Not done**: see [docs/LIMITS.md](docs/LIMITS.md) |

## Technical details

### The problem, with sources

Institutional RWA holders on Stellar ($3.5B-$4.9B market) face a daily exit trap. Primary issuer redemptions settle on `T+1` to `T+3` bank wires, while instant exits on shallow Stellar DEX pools such as Aquarius inflict a `-10.3%` price impact (`-$11,862` slippage loss on a `100,000 USDY` exit). The root cause is structural: constant-product AMMs force liquidity providers to park idle capital 24/7, leaving only `$8.7M` in thin pool depth. This crunch peaks during evenings and weekends, when Meridian 2026 data shows over `40%` of Spiko tokenized T-bill redemptions occur.

Thin spot pools also create an oracle failure mode. As demonstrated by the `$10.2M-$10.97M` YieldBlox oracle incident in February 2026, pricing RWA liquidations from a single shallow market allows one transaction to distort the reference price and drain escrow value.

Finally, regulated Stellar RWAs such as Ondo USDY (`$537.86M` market cap, `AUTH_REVOCABLE` and `AUTH_CLAWBACK_ENABLED`) allow the asset issuer to execute a Layer-1 SAC `clawback` directly out of a smart contract without calling any contract method. Standard DeFi vaults assume internal accounting matches real token balances, so they continue settling orders against missing reserves (`Actual Vault Balance < Owed to Sellers`).

> **Primary Market Research & Evidence Pack:** Every market figure above—including the live Dec 17 Aquarius `-10.3%` (`-$11,862`) swap quote, Stellar Horizon Mainnet asset-flag audits (`revocable` / `clawback_enabled`), and Meridian 2026 redemption data—is backed by 9 live screenshots and 30 primary citations in our standalone evidence repository: **[rebelchain/sluice-research](https://github.com/rebelchain/sluice-research)**.

### How each problem is answered

- **Exit Trap -> Exit Auction (`0.5% -> 8.0%` linear Dutch Auction, `$0` parked USDC):** Sellers escrow RWA tokens into a linear Dutch Auction starting at `0.50%` discount (`9950 bps`, costing `-$578` on `$100k` and saving `~$11,284` vs. Aquarius) down to a hard `8.00%` floor (`9200 bps`). Competing LPs stop the auction early and settle directly in 1 atomic transaction (~5 seconds) with zero idle pool capital.
- **Single-Price Risk -> Price Guard (Reflector + Chainlink):** Normalizes Reflector SEP-40 (`14dp`) and Chainlink Proxy (`18dp`) to `7dp` Stellar stroops and pauses quotes if either feed is older than `90,000s` or diverges by more than `150 bps`.
- **Silent Clawback -> Clawback Lock (`Actual Vault Balance >= Owed to Sellers`):** `open_exit`, `fill_exit` and `cancel_exit` check the vault first and are rejected while it holds less than it owes (`ReserveDeficitDetected`). Anyone can then call `reconcile_and_trip()` to freeze the protocol (`ProtocolFrozen #2`) until the shortfall is covered and the admin resumes it.

### One-transaction settlement and the signed cap

`price-adapter` turns Reflector (14 decimals) and Chainlink (18 decimals) into one 7-decimal price. It gives no price if either feed is older than `90,000s` or the two differ by more than `150 bps`.

The auction price falls between the moment a buyer signs and the moment the ledger runs the transaction. A signature over an exact USDC amount would then no longer match the Soroban authorization tree (`a280c3b`). So the buyer calls `fill_exit(order_id, taker, max_quote_amount)` and signs a cap (the app adds `+0.25%`). The contract pulls the cap, pays the seller the exact ledger-time `quote_amount`, returns the rest to the buyer and delivers the tokens, all in one transaction.

### Invariant

`Actual Vault Balance (actual_rwa_balance) >= Owed to Sellers (recorded_rwa_balance)` must hold for `open_exit`, `fill_exit` and `cancel_exit` to go through.

## Roadmap

1. **Open-Source Reference Solver / Keeper Bot:** Automated 24/7 LP solver monitoring `ExitOpened` Soroban events, quoting against live Reflector + Chainlink prices, and submitting competing `fill_exit` transactions near `0.50%` discount.
2. **Seller Controls v2:** Expose `cancel_exit` directly in the `/app` order inspector and allow sellers to configure custom maximum discount floors per exit order (within protocol safety bounds).
3. **Mainnet RWA NAV Feeds & Group B Institutional Adapters:** Wire Mainnet `price-adapter` to live RWA NAV feeds (Reflector + RedStone/Chainlink) and add issuer-coordinated trustline allowlist adapters for Group B (`auth_required: true`) regulated assets after external security audit.

## Documentation

| Document | Contents |
| :--- | :--- |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | 2-contract Protocol 30 design, dual-oracle normalization, 1-tx atomic fill, 2-layer clawback lock, and `/api/judge/run` relay |
| [docs/SECURITY.md](docs/SECURITY.md) | Threat model, mitigations, auth-tree jitter fix (`a280c3b`), secret isolation, and the test suites |
| [docs/LIMITS.md](docs/LIMITS.md) | Technical limits, Testnet oracle feed substitution, asset group scope, and unaudited status |
| [docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md) | 2 to 2.5 minute recording script across `/`, `/app`, `/judge`, and `/stats` |
| [apps/web/ASSETS.md](apps/web/ASSETS.md) | Token, protocol, and brand asset inventory and attribution |
| [AI_USAGE.md](AI_USAGE.md) | AI development disclosure, demo video toolchain, and media honesty attestation |
| [LICENSE](LICENSE) | MIT License |
