# Common Library

`common` is the shared Rust library for the five deployable Soroban contracts.
It is a normal workspace crate, not a contract: it has no contract entrypoints
and produces no deployable WASM of its own. Each contract compiles the library
into its standalone WASM artifact.

## What belongs here

- Workspace-wide contract types whose encoded shape must agree across
  cross-contract boundaries, such as the records in
  `src/shipment.rs` and `src/escrow.rs`.
- Shared policy constants and helpers, including the persistent-storage TTL
  policy and contract version/migration support in `src/lib.rs`.

Keep shared contract types and policy values defined once here rather than
copying them into individual contracts. Soroban contract types are decoded at
cross-contract boundaries, so independently maintained copies can drift and
become incompatible.

## Build and test

Run from the `contracts/` workspace root:

```sh
cargo test -p common
cargo test --workspace
```

Changes to shared types or helpers should also be checked against the full
workspace because they are compiled into all five contract artifacts. See the
[workspace guide](../README.md) for deployment relationships and WASM size
checks.
