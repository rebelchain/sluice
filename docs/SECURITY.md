# Security and threat model

Sluice handles escrowed RWA tokens and atomic USDC settlement on Stellar Soroban. This document records the active threat model, concrete mitigations implemented in code, and verified test coverage.

## Threat model and mitigations

| Threat | Attack or failure vector | Mitigation in Sluice | Verification |
| :--- | :--- | :--- | :--- |
| Single-oracle / SDEX manipulation | Spot DEX pool manipulation on thin weekend books (analogous to the $10.2M-$10.97M YieldBlox incident) | `price-adapter` requires dual-oracle consensus across Reflector SEP-40 (14dp) and Chainlink Proxy (18dp), rejecting quotes if either feed is older than `90,000s` or if cross-oracle spread exceeds `150 bps`. | `test_rejects_stale_oracle`, `test_rejects_oracle_deviation_over_150_bps`, `test_rejects_missing_or_non_positive_oracle_prices` |
| Soroban auth-tree drift during Dutch Auction decay | Live `quote_amount` decreases between tx simulation and ledger inclusion, invalidating exact-amount `USDC.transfer` auth entries | Commit `a280c3b` updates `fill_exit` to pull caller-signed deterministic `max_quote_amount`, forward exact ledger-time `quote_amount` to seller, and refund surplus atomically in the same transaction. | Live Testnet `fill_exit` (`94542370...5a9f0436`) + `test_atomic_fill_rejects_insufficient_balance_and_non_allowlisted_lp` |
| Out-of-band L1 SAC issuer clawback | Issuer burns escrowed `mockUSDY` directly via SAC `clawback`, creating silent insolvency while orders continue filling | Layer-1 inline check blocks mutations on deficit (`ReserveDeficitDetected`); Layer-2 permissionless `reconcile_and_trip()` freezes protocol (`ProtocolFrozen`) and records exact `deficit`. | `test_sac_clawback_trips_circuit_breaker_and_freezes_protocol` + live Testnet receipts (`ebe14de8...`, `59a8d393...`) |
| Premature unfreeze before solvency | Compromised or premature admin attempts to resume protocol while clawback deficit still exists | `resume_after_reconciliation()` enforces `rwa_token.balance(&self) >= state.recorded_rwa_balance` on-chain before resetting `deficit = 0` and `status = Active`. | `test_sac_clawback_trips_circuit_breaker_and_freezes_protocol` + live Testnet receipts (`15451a55...`, `ba425502...`) |
| Unauthorized cancel, double-fill, or non-allowlisted taker | Third party cancels seller order, replays `fill_exit` on a filled order, or bypasses institutional LP allowlist | `cancel_exit` enforces `order.seller.require_auth()`; orders transition strictly `Open -> Filled | Cancelled` (`OrderNotOpen` on replay); `fill_exit` enforces `TakerNotAllowlisted` when `allowlist_enabled == true`. | `test_cancel_exit_auth_and_double_fill_prevention`, `test_atomic_fill_rejects_insufficient_balance_and_non_allowlisted_lp` |
| Escrow accounting drift across mixed operations | Rounding or state bug causes `recorded_rwa_balance` to diverge from actual contract SAC holdings | Seeded property/invariant suite runs 50+ pseudo-random `open_exit`, `fill_exit`, and `cancel_exit` operations and asserts `actual == recorded == sum(open_orders)` after every single step. | `test_invariant_actual_equals_recorded_balance_across_random_steps` |
| Server-side secret leakage or sequence collision in `/api/judge/run` | Concurrent clicks cause `tx_bad_seq`, or error traces leak `JUDGE_*` Stellar secret seeds | `JUDGE_ADMIN_SECRET`, `JUDGE_ISSUER_SECRET`, `JUDGE_HOLDER_SECRET`, and `JUDGE_LP_SECRET` are read only in server runtime from gitignored `.env.local`; `sanitizeError()` redacts `\bS[A-Z2-7]{55}\b`; an in-process mutex rejects concurrent calls with HTTP `409`; `scripts/check-hygiene.mjs` blocks secret patterns in tracked files. | `node scripts/check-hygiene.mjs` + `apps/web/src/app/api/judge/run/route.ts` |

## Automated test summary

Running `cargo test --workspace` executes 11 tests across both contracts (11 passed, 0 failed, 0 ignored):

- **`price-adapter` (6 tests):**
  - `test_constructor_rejects_invalid_config`
  - `test_rejects_stale_oracle`
  - `test_rejects_oracle_deviation_over_150_bps`
  - `test_rejects_missing_or_non_positive_oracle_prices`
  - `test_happy_path_normalization_and_weekend_haircut`
  - `test_admin_auth_and_config_guards`
- **`sluice-settlement` (5 tests):**
  - `test_dutch_auction_decay_and_floor_9200_bps`
  - `test_atomic_fill_rejects_insufficient_balance_and_non_allowlisted_lp`
  - `test_sac_clawback_trips_circuit_breaker_and_freezes_protocol`
  - `test_cancel_exit_auth_and_double_fill_prevention`
  - `test_invariant_actual_equals_recorded_balance_across_random_steps`

## Audit status

These smart contracts have been tested via unit, negative-control, invariant, and live Stellar Testnet E2E runs, but have **not** undergone an external third-party security audit. Do not deploy to Stellar Mainnet with real institutional funds without a formal audit.
