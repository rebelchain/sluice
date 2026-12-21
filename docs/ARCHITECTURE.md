# Architecture

Sluice consists of two Stellar Soroban Protocol 30 smart contracts (`price-adapter` and `sluice-settlement`) and a Next.js App Router frontend (`apps/web`) that reads Soroban Testnet RPC directly with zero indexing database.

## System overview

```text
RWA Holder (Seller)                       Liquidity Taker (LP)
      | open_exit(rwa_amount, duration)          | fill_exit(order_id, taker, max_quote_amount)
      v                                          v
+---------------------------------------------------------------+
|                sluice-settlement (Protocol 30)                |
|  - Escrow mockUSDY SAC & track recorded_rwa_balance           |
|  - Linear Dutch Auction decay: 9950 bps -> 9200 bps floor     |
|  - 1-tx atomic fill: pull max_quote, pay exact, refund excess |
|  - Layer-1 inline guard + Layer-2 reconcile_and_trip()        |
+------------------------+--------------------------------------+
                         | get_price()
                         v
+---------------------------------------------------------------+
|                  price-adapter (Protocol 30)                  |
|  - Reflector SEP-40 (14dp -> 7dp)                             |
|  - Chainlink Proxy  (18dp -> 7dp)                             |
|  - Guards: staleness <= 90,000s, spread <= 150 bps            |
+---------------------------------------------------------------+
```

## Dual-oracle price normalization (`price-adapter`)

`price-adapter` (`CAN5HGSP4IDZYSCC7IWPP4ERZMWQETISNJB7BVQOBVEZQWOAK3WUV62F`) reads two independent external feeds on Stellar Testnet and outputs a single 7-decimal Stellar stroop reference price:

1. **Reflector SEP-40 (`CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63`):** Returns `USDC/USD` scaled to 14 decimals. The adapter scales it down by `10^7` to 7 decimals.
2. **Chainlink Proxy (`CBUF6IADAWPWIDWRTHJNINKXHG2UTIQ6TU2F2HRAXWAI7OT3KJPKK6O4`):** Returns `USDC/USD` (`0x01a80ff2...`) scaled to 18 decimals. The adapter scales it down by `10^11` to 7 decimals.
3. **Validation guards:** Both prices must be strictly positive, both timestamps must satisfy `ledger_ts - feed_ts <= 90_000` seconds, and the cross-oracle spread must satisfy `|p1 - p2| * 10_000 / min(p1, p2) <= 150` bps. If any guard fails, `get_price()` returns a typed `PriceError` (`StalePrice`, `DeviationExceeded`, or `InvalidOraclePrice`), halting auction fills cleanly.
4. **Optional weekend haircut:** When `weekend_mode` is enabled by admin, the reference price is reduced by `weekend_haircut_bps` before returning the quote.

## 1-tx atomic direct settlement (`sluice-settlement`)

`sluice-settlement` (`CAKYUOXK5FEBEWSDYMZ6CE46KHRJZLBMSAZNYLQVEPNEIP3REJKTWJTQ`) settles RWA exits directly between seller and LP without an intermediary liquidity pool:

- **Dutch Auction pricing:** An order opened at `created_at` with `duration_secs` decays linearly from `start_bps = 9950` (99.50%) down to a hard clamp at `floor_bps = 9200` (92.00%).
- **Deterministic `max_quote_amount` settlement (`a280c3b`):** Because Soroban simulation constructs an authorization tree before ledger inclusion, a decaying quote can decrease by a few stroops between simulation and execution. To keep the taker's `USDC.transfer` authorization valid across ledger jitter, `fill_exit` pulls the caller-specified `max_quote_amount` from `taker` into the contract, computes the exact ledger-time `quote_amount`, rejects if `quote_amount > max_quote_amount`, forwards `quote_amount` to `seller`, refunds `max_quote_amount - quote_amount` back to `taker`, and transfers the escrowed `mockUSDY` to `taker` in the same atomic transaction.
- **Zero-intermediary custody:** `USDC` never sits idle in the contract; `sluice-settlement` holds only escrowed `mockUSDY` for `Open` orders and zeroes out `USDC` within the single `fill_exit` invocation.

## Two-layer SAC clawback circuit breaker

Regulated Stellar assets use Layer-1 SAC clawback flags (`AUTH_CLAWBACK_ENABLED`), allowing an issuer to burn tokens directly from a contract address without calling any contract entrypoint. Sluice defends against silent insolvency with two layers:

1. **Layer 1 (Inline mutation guard):** Before executing `open_exit`, `fill_exit`, or `cancel_exit`, the contract checks `rwa_token.balance(&self) >= state.recorded_rwa_balance`. If a deficit exists, the call reverts immediately with `SettlementError::ReserveDeficitDetected`, preventing any settlement against phantom reserves.
2. **Layer 2 (Permissionless circuit breaker and solvency gate):** Anyone can invoke `reconcile_and_trip()`. If `actual < recorded`, the contract commits `status = Frozen`, records `deficit = recorded - actual`, and emits a trip timestamp. While `Frozen`, all exit mutations revert with `SettlementError::ProtocolFrozen`. Admin can call `resume_after_reconciliation()` only after the actual SAC balance is replenished so `actual >= recorded`, at which point `deficit` resets to `0` and `status` returns to `Active`.

## Web application and `/judge` server-side relay

`apps/web` exposes four routes built on Next.js 15 App Router:

- `/` (Landing & Slippage Proof): Live Testnet KPI strip, empirical Aquarius vs. Sluice comparison, and architecture diagram.
- `/app` (Live Exit Desk): Read-only by default; integrates Stellar Wallets Kit (`@creit.tech/stellar-wallets-kit`) only when signing `open_exit` or `fill_exit`.
- `/stats` (Proof of Reserves): Live `actual` vs. `recorded` balance telemetry, permissionless `reconcile_and_trip` trigger, dual-oracle health strip, and verified contract registry read from `deployments/testnet.json`.
- `/judge` (One-Click Live Testnet Tour): Calls `POST /api/judge/run` (Node.js runtime) so judges can execute all four on-chain stages without installing a wallet. Each stage is state-aware and self-healing: it inspects live ledger state first, seeds any missing prerequisite order or replenishes an exact clawback shortfall, submits signed Soroban transactions via server-only `JUDGE_*` keypairs, and returns before/after state diffs plus clickable Stellar Expert transaction URLs.
