# Upgrading a contract

Every contract has admin-only `upgrade(new_wasm_hash)`, `migrate()` and
`get_version()`. The contract id and all storage are kept.

1. If the release changes stored data, add the migration to `common::migrate`
   and bump `common::CONTRACT_VERSION`.
2. Build and install the new Wasm: `stellar contract build`, then
   `stellar contract upload --wasm <file>`, which prints the hash.
3. Rehearse on testnet with a copy of the current Wasm and real-looking state,
   and read that state back after upgrading.
4. Optionally `pause`, then invoke `upgrade --new_wasm_hash <hash>` as admin and
   check for the `upgraded` event.
5. Invoke `migrate`, confirm `get_version`, smoke-test, `unpause`.

To roll back, `upgrade` to the previous hash. Data already migrated is not
reverted, so write migrations the old code can still read.
