# Sluice contracts

Two Soroban contracts written in Rust:

- `price-adapter`: one checked price from Reflector and Chainlink.
- `sluice-settlement`: the vault, the Dutch auction and the safety lock.

Run the tests from the repository root with `cargo test --workspace`. Deployed IDs are in [deployments/testnet.json](../deployments/testnet.json). Design: [docs/ARCHITECTURE.md](../docs/ARCHITECTURE.md). The contracts are on Testnet only and are not externally audited.
