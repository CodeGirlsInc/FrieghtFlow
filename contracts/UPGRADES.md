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

## Not upgradable in place

These releases changed stored layouts without a migration. Deploy fresh
contracts, or write the migration first, if an older version holds live data:

- `shipment`: `Shipment` gained `expires_at`, and the shipper, carrier and open
  lists moved to paged keys. Old records fail to decode and old lists read empty.
- `document`: `ShipmentDocs` moved to paged keys, so old lists read empty.
- `reputation`: `rating_count` and `total_rating_points` widened to `u64`.
- `escrow`, `document` and `reputation` decode `Shipment`, so upgrade them
  together with `shipment`.
- `identity`: existing wallets are unverified until `attest_identity` is called.

To roll back, `upgrade` to the previous hash. Data already migrated is not
reverted, so write migrations the old code can still read.
