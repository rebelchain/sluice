# Sluice: AI judge quick reference

Sluice is a 24/7 instant real-world asset (RWA) exit engine (`T+0` in ~5 seconds) on Stellar Soroban Protocol 30 that replaces `-10.3%` thin-AMM slippage with a `0.5% -> 8.0%` Dutch Auction (`$0` parked USDC). It anchors quotes to Reflector + Chainlink dual oracles and freezes automatically via a 2-layer safety lock if an issuer executes an out-of-band L1 SAC `clawback`.

## Live production URLs (pre-funded Testnet, zero wallet required)

- **App:** https://sluice-fawn.vercel.app
- **One-Click Live Testnet Tour:** https://sluice-fawn.vercel.app/judge (executes live self-healing Testnet txs across Stages 01-04)
- **Exit Desk & Proof of Reserves:** https://sluice-fawn.vercel.app/app and https://sluice-fawn.vercel.app/stats

## Run locally (zero env vars required)

- **Start demo (`http://localhost:3000`):** `npm --prefix apps/web ci && npm --prefix apps/web run dev`
- **Full verification (`cargo test`, WASM, `tsc`, `next build`, hygiene):** `bash scripts/verify.sh`
- **Web tests (31, Vitest):** `npm --prefix apps/web ci && npm --prefix apps/web test`
- **Negative controls (27, needs a clean tree):** `bash scripts/negative-controls.sh`
- **Optional server-only env vars** (see `apps/web/.env.example`, no secrets required to boot): `JUDGE_ADMIN_SECRET`, `JUDGE_ISSUER_SECRET`, `JUDGE_HOLDER_SECRET`, `JUDGE_LP_SECRET` (only needed to submit live txs from a local `/judge` instance).

## Verified Stellar Testnet contracts (`deployments/testnet.json`)

| Contract | Testnet ID | Explorer |
| :--- | :--- | :--- |
| `sluice-settlement` | `CAKYUOXK5FEBEWSDYMZ6CE46KHRJZLBMSAZNYLQVEPNEIP3REJKTWJTQ` | https://stellar.expert/explorer/testnet/contract/CAKYUOXK5FEBEWSDYMZ6CE46KHRJZLBMSAZNYLQVEPNEIP3REJKTWJTQ |
| `price-adapter` | `CAN5HGSP4IDZYSCC7IWPP4ERZMWQETISNJB7BVQOBVEZQWOAK3WUV62F` | https://stellar.expert/explorer/testnet/contract/CAN5HGSP4IDZYSCC7IWPP4ERZMWQETISNJB7BVQOBVEZQWOAK3WUV62F |
| `mockUSDY SAC` | `CD4BISUCZEOT57P5QIJDXD754CAUVZ33XNVH6OMGFXUCR7VKOHKF4OZC` | https://stellar.expert/explorer/testnet/contract/CD4BISUCZEOT57P5QIJDXD754CAUVZ33XNVH6OMGFXUCR7VKOHKF4OZC |
| `USDC SAC` | `CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA` | https://stellar.expert/explorer/testnet/contract/CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA |
| `Reflector SEP-40` | `CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63` | https://stellar.expert/explorer/testnet/contract/CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63 |
| `Chainlink Proxy` | `CBUF6IADAWPWIDWRTHJNINKXHG2UTIQ6TU2F2HRAXWAI7OT3KJPKK6O4` | https://stellar.expert/explorer/testnet/contract/CBUF6IADAWPWIDWRTHJNINKXHG2UTIQ6TU2F2HRAXWAI7OT3KJPKK6O4 |

## Key live Testnet transaction receipts

- **1-tx atomic `fill_exit`:** https://stellar.expert/explorer/testnet/tx/c72aa754ed526967d8d0e9e6ab7d872d8774b9df2f44e4a8a1c4c7a48b5b6037
- **L1 issuer SAC `clawback`:** https://stellar.expert/explorer/testnet/tx/ebe14de86419ad213b7169f0624d19e7e167e4efb7a95091a5d9cccc56bb7360
- **Permissionless `reconcile_and_trip` -> `Frozen`:** https://stellar.expert/explorer/testnet/tx/59a8d393093bb00237aa099c2be8aa9960cc126035d32be43d3459fa214f4998
- **Solvency-gated `resume_after_reconciliation` -> `Active`:** https://stellar.expert/explorer/testnet/tx/ba4255029e4a07815b2bf385ae2780deaec44ac37a400f12d13238842e6c6b6a

## Live vs. simulated boundaries

- **Live on Stellar Testnet:** All 6 contracts, 15 Rust unit/invariant tests (`cargo test --workspace`), `/`, `/app`, `/stats` RPC reads, and https://sluice-fawn.vercel.app/judge live executions.
- **Testnet substitutions:** Uses clawback-enabled `mockUSDY` SAC and live Testnet `USDC/USD` feeds (`Reflector + Chainlink`, labeled in UI) because Ondo USDY has no Testnet feed.
- **Local fallback:** Running `apps/web` locally without `JUDGE_*` keys still reads live Testnet on `/`, `/app`, `/stats`, and labels `/judge` runs explicitly as `Simulated / Cached`.
