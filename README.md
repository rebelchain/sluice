# Sluice

Weekend T+0 real-world asset (RWA) exit desk and Stellar Asset Contract (SAC) clawback circuit breaker on Stellar Soroban (Protocol 30).

- **Live Demo:** https://sluice-fawn.vercel.app
- **One-Click Judge Tour (Zero Wallet):** https://sluice-fawn.vercel.app/judge
- **Live Proof of Reserves:** https://sluice-fawn.vercel.app/stats

## The problem

Institutional tokenized treasury holders lose primary redemption access every Friday at 5:00 PM when traditional bank wires close. Meridian 2026 settlement data shows that over 40% of Spiko tokenized T-bill redemptions occur during evenings and weekends, forcing holders who need immediate USD liquidity into shallow on-chain AMMs. On Stellar weekend liquidity pools such as Aquarius, exiting 100,000 USDY incurs a -10.3% price impact, destroying $11,862 in net asset value before Monday settlement opens.

Existing DeFi primitives fail regulated RWAs in two structural ways. First, single-source or spot-DEX price feeds can be manipulated on thin weekend orderbooks, as demonstrated by the $10.2M to $10.97M YieldBlox oracle exploit. Second, naive escrow vaults assume token balances change only through smart-contract calls. Regulated Stellar RWAs use Layer-1 SAC clawback flags (`AUTH_CLAWBACK_ENABLED`), meaning an issuer can burn tokens directly out of a contract escrow without invoking the contract; without balance reconciliation, the contract keeps settling against phantom reserves.

Sluice replaces weekend AMM slippage with a deterministic Dutch Auction (`99.50% -> 92.00%` floor, costing $578 at start quote and saving ~$11,284 per $100k exit compared to the Aquarius baseline), anchored to a dual-oracle price adapter and protected by a two-layer SAC clawback circuit breaker.

## How it works

1. **Quote.** `price-adapter` reads Reflector SEP-40 (14 decimals) and Chainlink Proxy (18 decimals), normalizes both to 7-decimal Stellar stroops, and halts quotes if either feed exceeds 90,000 seconds of staleness or diverges by more than 150 bps. Every exit quote is anchored to dual-oracle consensus rather than spot pool reserves.
2. **Escrow.** A seller calls `open_exit(seller, rwa_amount, duration_secs)` on `sluice-settlement`, locking `mockUSDY` into contract escrow and incrementing `recorded_rwa_balance`. The order begins at 9950 bps (99.50% of oracle reference) and decays linearly to a hard 9200 bps floor.
3. **Settle.** A liquidity taker calls `fill_exit(order_id, taker, max_quote_amount)` in a single atomic transaction. To prevent Soroban authorization-tree drift during live decay (`a280c3b`), the contract pulls `max_quote_amount` in USDC, forwards the exact ledger-time `quote_amount` to the seller, refunds any surplus back to the taker, and delivers the escrowed `mockUSDY` to the taker.
4. **Guard.** Before mutating state, `sluice-settlement` enforces a Layer-1 inline solvency check (`actual_rwa_balance >= recorded_rwa_balance`). If an issuer executes an out-of-band L1 SAC `clawback`, any account can call permissionless `reconcile_and_trip()` (Layer-2) to freeze the protocol, record the exact `deficit`, and block all new exits or fills until reserves are replenished and `resume_after_reconciliation()` verifies solvency on-chain.

> Invariant: `rwa_token.balance(sluice_settlement) >= state.recorded_rwa_balance` must hold for the protocol to remain `Active`.

## Verified Testnet deployment

All contract IDs and transaction receipts below come directly from [deployments/testnet.json](deployments/testnet.json) on Stellar Testnet (`Test SDF Network ; September 2015`).

### Contracts

| Contract | Role | Testnet Contract ID | Explorer |
| :--- | :--- | :--- | :--- |
| `sluice-settlement` | Dutch Auction escrow and 2-layer SAC clawback circuit breaker | `CAKYUOXK5FEBEWSDYMZ6CE46KHRJZLBMSAZNYLQVEPNEIP3REJKTWJTQ` | [View](https://stellar.expert/explorer/testnet/contract/CAKYUOXK5FEBEWSDYMZ6CE46KHRJZLBMSAZNYLQVEPNEIP3REJKTWJTQ) |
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
| 3 | `open_exit` (Order #2 for clawback test) | [`d84da541...d86f97b6`](https://stellar.expert/explorer/testnet/tx/d84da5414a76d0df7ee783edc3be268a41ad5db18f4325e50466e857d86f97b6) |
| 4 | Issuer L1 SAC `clawback` (2 mockUSDY) | [`ebe14de8...56bb7360`](https://stellar.expert/explorer/testnet/tx/ebe14de86419ad213b7169f0624d19e7e167e4efb7a95091a5d9cccc56bb7360) |
| 5 | Permissionless `reconcile_and_trip` -> `Frozen` | [`59a8d393...214f4998`](https://stellar.expert/explorer/testnet/tx/59a8d393093bb00237aa099c2be8aa9960cc126035d32be43d3459fa214f4998) |
| 6 | Issuer SAC `mint` (replenish exact deficit) | [`15451a55...e84f7f58`](https://stellar.expert/explorer/testnet/tx/15451a555686f6bc14664db029b2cd37ed268c4bc212436d82f91ab4e84f7f58) |
| 7 | Admin `resume_after_reconciliation` -> `Active` | [`ba425502...e6c6b6a`](https://stellar.expert/explorer/testnet/tx/ba4255029e4a07815b2bf385ae2780deaec44ac37a400f12d13238842e6c6b6a) |

## Quickstart

1. Run the full verification suite (11 Rust unit/invariant tests, Soroban WASM artifact check, TypeScript type-check, Next.js production build, and repository hygiene scan):
   ```bash
   bash scripts/verify.sh
   ```
2. Run the standalone repository hygiene and secret-leak check:
   ```bash
   node scripts/check-hygiene.mjs
   ```
3. Start the web application locally:
   ```bash
   cd apps/web
   npm install
   cp .env.example .env.local
   npm run dev
   ```
   Open `http://localhost:3000`. All four routes (`/`, `/app`, `/judge`, `/stats`) read live Stellar Testnet RPC without requiring a wallet connection.
4. Run the zero-wallet **One-Click Live Testnet Tour** at `/judge`:
   - Configure the four server-only Testnet secret keys in `apps/web/.env.local` (`JUDGE_ADMIN_SECRET`, `JUDGE_ISSUER_SECRET`, `JUDGE_HOLDER_SECRET`, `JUDGE_LP_SECRET`) to execute live state-aware transactions on Testnet via `POST /api/judge/run`.
   - Stages `01` through `04` automatically seed prerequisites, submit live transactions (`fill_exit`, SAC `clawback`, `reconcile_and_trip` with `ProtocolFrozen` RED control, and deficit replenishment + `resume_after_reconciliation`), and display clickable Stellar Expert links with before/after on-chain state diffs.

## Documentation

| Document | Contents |
| :--- | :--- |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | 2-contract Protocol 30 design, dual-oracle normalization, 1-tx atomic fill, 2-layer clawback guard, and `/api/judge/run` relay |
| [docs/SECURITY.md](docs/SECURITY.md) | Threat model, mitigations, auth-tree jitter fix (`a280c3b`), secret isolation, and 11-test Red-Green suite |
| [docs/LIMITS.md](docs/LIMITS.md) | Honest technical boundaries, Testnet oracle feed substitution, asset group scope, and unaudited status |
| [docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md) | Structured 2 to 2.5 minute walkthrough script across `/`, `/app`, `/judge`, and `/stats` |
| [AI_USAGE.md](AI_USAGE.md) | AI development disclosure and zero-generative-media attestation |
| [LICENSE](LICENSE) | MIT License |
