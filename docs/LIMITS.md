# Technical limits and boundaries

This document states the verified technical scope, Testnet substitutions, and known limitations of Sluice.

## Testnet oracle feed substitution

- **Live Testnet feed is `USDC/USD`, not `USDY/USD`:** On Stellar Testnet, RedStone is Mainnet-only and Ondo `USDY` does not publish a live Testnet oracle feed. Rather than deploying a static mock oracle, Sluice wires `price-adapter` to live Stellar Testnet Reflector SEP-40 and Chainlink Proxy `USDC/USD` feeds (`deployments/testnet.json`).
- **UI transparency:** The **Two price sources** card on `/app` and `/stats` says `Testnet feed: USDC/USD.` Moving to Mainnet requires updating `price-adapter` feed identifiers to the target RWA NAV feed (e.g., `USDY/USD` or `BENJI/USD`).

## Asset class scope (Group A vs. Group B)

- **Supported (Group A):** Sluice targets regulated Stellar RWAs configured with `AUTH_REVOCABLE` and `AUTH_CLAWBACK_ENABLED` but `auth_required: false` (such as `mockUSDY` on Testnet and permissionless-transfer yield tokens), allowing any allowlisted LP or escrow contract to hold the SAC asset without per-account issuer trustline approval.
- **Not supported without issuer integration (Group B):** Assets requiring `auth_required: true` per-account issuer authorization (where every new LP account must receive an explicit issuer `set_trust_line_flags` authorization before receiving tokens) require an off-chain KYC/allowlist bridge that is outside this scope.

## Option A functional scope

- **No lending pool or margin mechanics:** Sluice is scoped strictly to direct T+0 Dutch Auction exits (`price-adapter` + `sluice-settlement`). Borrowing, interest-rate models, pooled lender deposits, collateral health factors, governance tokens, and cross-chain bridges are intentionally excluded.
- **Single-order full fills:** `fill_exit` settles an entire open order in one atomic transaction; partial fills are not implemented.

## Operational and deployment limits

- **In-process mutex on `/api/judge/run`:** The API behind the live demo serializes Testnet transactions using an in-memory lock (`globalThis.__sluiceJudgeActiveScenario`). This prevents `tx_bad_seq` collisions on a single Node.js server instance, but multi-instance serverless deployments would require an external distributed lock (such as Redis or Postgres advisory locks) if multiple judges click simultaneously across replicas.
- **No usage limit per visitor:** `/api/judge/run` has no rate limit per visitor; it only runs one stage at a time per server instance (a second call gets HTTP `409`), and it signs with the project's own Testnet accounts.
- **Connection drop on a direct visit:** if the connection drops while `/app`, `/stats` or `/judge` is opened directly from its address, the page stays at `Reading…` until it is reloaded (opened through a link on the site, it reads again on its own).
- **`Missing` while frozen:** while the protocol is frozen, `Missing` on `/judge` uses the deficit the contract recorded, which can differ from `Owed to sellers` minus `Vault holds` until the protocol is reopened.
- **RPC dependency and fallback:** Frontend routes read live Soroban Testnet RPC directly (`6.5s` timeout). If the public Testnet RPC endpoint rate-limits or times out, the UI degrades to a deterministic cached Testnet seed labeled `Simulated / Cached` with a `Retry Live RPC` control.
- **Testnet-only, unaudited:** Both contracts are deployed on Stellar Testnet only and have not been audited by an external security firm.

## Dependency audit (`npm audit`)

Run in `apps/web` on 2026-12-30: 37 findings, 16 high, 9 moderate, 12 low, 0 critical.

`npm audit --omit=dev` reports the same 37, so they are in the dependencies of the app itself, not only in development tools. The flagged direct dependencies are `@creit.tech/stellar-wallets-kit` (high), `@stellar/stellar-sdk` (high) and `next` (moderate). We have not checked which affected functions the site actually calls, and the findings are not fixed.
