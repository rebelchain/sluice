# Technical limits and boundaries

This document states the verified technical scope, Testnet substitutions, and known limitations of Sluice.

## Testnet oracle feed substitution

- **Live Testnet feed is `USDC/USD`, not `USDY/USD`:** On Stellar Testnet, RedStone is Mainnet-only and Ondo `USDY` does not publish a live Testnet oracle feed. Rather than deploying a static mock oracle, Sluice wires `price-adapter` to live Stellar Testnet Reflector SEP-40 and Chainlink Proxy `USDC/USD` feeds (`deployments/testnet.json`).
- **UI transparency:** Every oracle health strip on `/app` and `/stats` explicitly displays the label `Testnet Oracle Feed: USDC/USD (Reflector + Chainlink)`. Moving to Mainnet requires updating `price-adapter` feed identifiers to the target RWA NAV feed (e.g., `USDY/USD` or `BENJI/USD`).

## Asset class scope (Group A vs. Group B)

- **Supported (Group A):** Sluice targets regulated Stellar RWAs configured with `AUTH_REVOCABLE` and `AUTH_CLAWBACK_ENABLED` but `auth_required: false` (such as `mockUSDY` on Testnet and permissionless-transfer yield tokens), allowing any allowlisted LP or escrow contract to hold the SAC asset without per-account issuer trustline approval.
- **Not supported without issuer integration (Group B):** Assets requiring `auth_required: true` per-account issuer authorization (where every new LP account must receive an explicit issuer `set_trust_line_flags` authorization before receiving tokens) require an off-chain KYC/allowlist bridge that is outside this scope.

## Option A functional scope

- **No lending pool or margin mechanics:** Sluice is scoped strictly to direct T+0 Dutch Auction exits (`price-adapter` + `sluice-settlement`). Borrowing, interest-rate models, pooled lender deposits, collateral health factors, governance tokens, and cross-chain bridges are intentionally excluded.
- **Single-order full fills:** `fill_exit` settles an entire open order in one atomic transaction; partial fills are not implemented.

## Operational and deployment limits

- **In-process mutex on `/api/judge/run`:** The zero-wallet Judge Tour API serializes Testnet transactions using an in-memory lock (`globalThis.__sluiceJudgeActiveScenario`). This prevents `tx_bad_seq` collisions on a single Node.js server instance, but multi-instance serverless deployments would require an external distributed lock (such as Redis or Postgres advisory locks) if multiple judges click simultaneously across replicas.
- **RPC dependency and fallback:** Frontend routes read live Soroban Testnet RPC directly (`6.5s` timeout). If the public Testnet RPC endpoint rate-limits or times out, the UI degrades to a deterministic cached Testnet seed labeled `Simulated / Cached` with a `Retry Live RPC` control.
- **Testnet-only, unaudited:** Both contracts are deployed on Stellar Testnet only and have not been audited by an external security firm.
