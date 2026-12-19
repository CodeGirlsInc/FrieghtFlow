# Soroban Contracts Workspace

This workspace contains five deployable Soroban contracts, the shared Rust
library they compile against, and an integration-test crate. The contract
crates produce independent WASM artifacts; `common` is not deployed as a
contract.

## Contract relationships

```text
                         +------------------+
                         |     shipment     |
                         +---------+--------+
                                   ^
                      reads status | reads parties
                         +---------+---------+
                         |                   |
                   +-----+-----+       +-----+------+
                   |   escrow  |       |  document  |
                   +-----------+       +------------+

  identity: independent wallet-to-identity-hash registry
  reputation: independent profiles/ratings; accepts stats from its configured
              authorized caller (the integration fixture uses shipment)
  common: shared Rust types and policy helpers compiled into each contract
```

Escrow validates funding against the shipment contract when linked. Document
registration checks shipment existence, status, and party membership. The
reputation contract does not have a Rust dependency on shipment; configure its
authorized caller to the contract or service that will call `update_stats`.
Identity has no runtime contract dependency on the other crates.

## Deployment and configuration order

Deploy and initialize `shipment` first because escrow and document depend on
its address. Identity can be deployed independently. Then deploy and initialize
the other contracts with the addresses required by their `initialize` methods.
All admin-only configuration calls below must be signed by the configured
admin.

| Contract | Initialize | Required post-deployment configuration |
|---|---|---|
| `shipment` | `initialize(admin)` | None |
| `identity` | `initialize(admin)` | None |
| `escrow` | `initialize(admin, token_contract)` | `set_shipment_contract(shipment_address)` and `set_treasury(treasury_address)` |
| `document` | `initialize(admin, shipment_address)` | Call `set_shipment_contract(shipment_address)` if the address needs to be changed or was not supplied at initialization |
| `reputation` | `initialize(admin, authorized_contract)` | `set_authorized_contract(address)` whenever the authorized stats caller must be changed |

The shipment address must be set on escrow before relying on its shipment,
party, and amount validation in `fund_escrow`. Without that link, escrow
funding skips those checks. Document must point at the same shipment deployment
used by the application. Set treasury explicitly to the intended fee recipient;
until configured, escrow uses the admin as the treasury. Reputation's
`authorized_contract` is the only non-admin caller allowed to update stats, so
it must match the actual caller. The integration fixture initializes it with
the shipment address.

## Build and test

The workspace pins Rust 1.82.0 and the `wasm32-unknown-unknown` target in
[`rust-toolchain.toml`](rust-toolchain.toml). Install Rustup; the pinned
toolchain and target are selected when commands run from this directory.

Run these commands from `contracts/`:

```sh
cargo fmt --all -- --check
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace
cargo build --release --target wasm32-unknown-unknown --all
```

The build produces deployable artifacts under
`target/wasm32-unknown-unknown/release/` for the five contract crates. To build
them and enforce each crate's configured WASM byte budget, run:

```sh
bash scripts/check-wasm-size.sh
```

The size check builds all workspace members and checks the five deployable
contract WASMs; it does not apply a budget to `common` or
`integration-tests`. On Windows, run the script from Git Bash or WSL.

## Crate guides

- [`identity/README.md`](identity/README.md): identity registry
- [`shipment/README.md`](shipment/README.md): lifecycle and status transitions
- [`escrow/README.md`](escrow/README.md): token custody and settlement
- [`document/README.md`](document/README.md): document hash registry
- [`reputation/README.md`](reputation/README.md): ratings and reputation stats
- [`common/README.md`](common/README.md): shared types and policy
- [`EVENTS.md`](EVENTS.md): event naming and payload conventions
- [`SECURITY-MODEL.md`](SECURITY-MODEL.md): trust boundaries and deployment checklist