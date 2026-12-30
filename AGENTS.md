# Sluice: AI judge quick reference

Sluice is a Stellar Testnet app (Soroban, Protocol 30) where holders of tokenized real-world assets (RWAs) sell them for USDC at any hour, and where trading stops if the vault holds less than it owes. A sale is a Dutch auction: the price starts `0.5%` below the reference price and drops to at most `8.0%` below until a buyer takes it.

## Try it (no wallet needed)

- **App:** https://sluice-fawn.vercel.app
- **Live demo:** https://sluice-fawn.vercel.app/judge (four stages with real Testnet transactions: Instant exit, Issuer pulls back, Safety lock, Cover and reopen)
- **Exit desk and Reserves:** https://sluice-fawn.vercel.app/app and https://sluice-fawn.vercel.app/stats
- **Video:** https://youtu.be/or0wgBY1tVE (1m21s; animation plus a real Testnet recording of `/judge`)

## Who it is for

Sellers who need USDC now instead of after a bank wire, buyers who want a discount without leaving money in a pool, and issuers who keep their right to take tokens back (clawback).

## How it works

1. `price-adapter` gives a price only if Reflector and Chainlink are fresh and close to each other.
2. The seller locks tokens with `open_exit`.
3. A buyer takes the order with `fill_exit` in one transaction.
4. `open_exit`, `fill_exit` and `cancel_exit` are rejected while the vault holds less than it owes. Anyone can then call `reconcile_and_trip()` to freeze the protocol; the admin reopens it with `resume_after_reconciliation()` once the shortfall is covered.

## Stellar Testnet contracts (`deployments/testnet.json`)

### Written by us

| Contract | Testnet ID | Explorer |
| :--- | :--- | :--- |
| `sluice-settlement` | `CAKYUOXK5FEBEWSDYMZ6CE46KHRJZLBMSAZNYLQVEPNEIP3REJKTWJTQ` | https://stellar.expert/explorer/testnet/contract/CAKYUOXK5FEBEWSDYMZ6CE46KHRJZLBMSAZNYLQVEPNEIP3REJKTWJTQ |
| `price-adapter` | `CAN5HGSP4IDZYSCC7IWPP4ERZMWQETISNJB7BVQOBVEZQWOAK3WUV62F` | https://stellar.expert/explorer/testnet/contract/CAN5HGSP4IDZYSCC7IWPP4ERZMWQETISNJB7BVQOBVEZQWOAK3WUV62F |

### Used by them (`mockUSDY` is a test token we issue ourselves)

| Contract | Testnet ID | Explorer |
| :--- | :--- | :--- |
| `mockUSDY SAC` | `CD4BISUCZEOT57P5QIJDXD754CAUVZ33XNVH6OMGFXUCR7VKOHKF4OZC` | https://stellar.expert/explorer/testnet/contract/CD4BISUCZEOT57P5QIJDXD754CAUVZ33XNVH6OMGFXUCR7VKOHKF4OZC |
| `USDC SAC` | `CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA` | https://stellar.expert/explorer/testnet/contract/CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA |
| `Reflector SEP-40` | `CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63` | https://stellar.expert/explorer/testnet/contract/CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63 |
| `Chainlink Proxy` | `CBUF6IADAWPWIDWRTHJNINKXHG2UTIQ6TU2F2HRAXWAI7OT3KJPKK6O4` | https://stellar.expert/explorer/testnet/contract/CBUF6IADAWPWIDWRTHJNINKXHG2UTIQ6TU2F2HRAXWAI7OT3KJPKK6O4 |

## Key live Testnet transaction receipts

- **1-tx atomic `fill_exit`:** https://stellar.expert/explorer/testnet/tx/c72aa754ed526967d8d0e9e6ab7d872d8774b9df2f44e4a8a1c4c7a48b5b6037
- **L1 issuer SAC `clawback`:** https://stellar.expert/explorer/testnet/tx/ebe14de86419ad213b7169f0624d19e7e167e4efb7a95091a5d9cccc56bb7360
- **Permissionless `reconcile_and_trip` -> `Frozen`:** https://stellar.expert/explorer/testnet/tx/59a8d393093bb00237aa099c2be8aa9960cc126035d32be43d3459fa214f4998
- **Solvency-gated `resume_after_reconciliation` -> `Active`:** https://stellar.expert/explorer/testnet/tx/ba4255029e4a07815b2bf385ae2780deaec44ac37a400f12d13238842e6c6b6a

## Run locally

- **Needs:** Node.js `^22.12.0`, `^24.0.0` or `>=26.0.0`, npm and git. No environment variables.
- **Clone:** `git clone https://github.com/rebelchain/sluice.git && cd sluice`
- **Start the demo (`http://localhost:3000`):** `npm --prefix apps/web ci && npm --prefix apps/web run dev`
- **Full checks (also need Rust, `wasm32v1-none`; the WASM step needs Stellar CLI v30+):** `bash scripts/verify.sh`
- **Web tests (62, Vitest):** `npm --prefix apps/web ci && npm --prefix apps/web test`
- **Contract tests (15):** `cargo test --workspace`
- **Negative controls (33, needs a clean tree and `python3`):** `bash scripts/negative-controls.sh`. The patches in `qa/mutations/` are deliberate damage used to test the tests.
- **Optional server-only env vars** (`apps/web/.env.example`): `JUDGE_ADMIN_SECRET`, `JUDGE_ISSUER_SECRET`, `JUDGE_HOLDER_SECRET`, `JUDGE_LP_SECRET`, only to send real transactions from a local `/judge`.

## Real, simulated, not finished

- **Real on Testnet:** our two contracts (`sluice-settlement`, `price-adapter`). They use four contracts whose code we did not write (`mockUSDY` SAC, `USDC` SAC, Reflector, Chainlink). Also real: the live reads on `/`, `/app`, `/stats`, `/judge`; the live demo transactions on the live site.
- **Stand-ins:** `mockUSDY` instead of Ondo USDY, and a `USDC/USD` price feed because USDY has no Testnet feed.
- **Simulated (labeled):** `/judge` stage runs on a local server without `JUDGE_*` keys (reads stay live), demo mode, and cached values when Testnet does not answer.
- **Not finished:** cancel button in the app, partial fills, solver bot, Mainnet, a usage limit on `/api/judge/run`. Not externally audited. Details: [docs/LIMITS.md](docs/LIMITS.md).
