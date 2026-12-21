# Contract event convention

Every state-changing entrypoint in every crate under `contracts/` publishes an
event. Off-chain consumers — the backend, indexers, monitoring — can follow
state by subscribing rather than polling contract storage.

Each crate implements this in its own `src/events.rs`, and its tests assert the
events in `src/test/events.rs`.

## Topics

Three topics, always in this order:

| # | Topic     | Type              | Meaning                                    |
|---|-----------|-------------------|--------------------------------------------|
| 1 | `subject` | `Symbol`          | Which contract emitted it                  |
| 2 | `action`  | `Symbol`          | What happened, as a past-tense verb        |
| 3 | `key`     | `u64` / `Address` | The entity the event is about              |

Subjects are `shipment`, `escrow`, `document`, `identity`, `reputation`.

The `key` is whatever identifies the entity for that contract: the shipment id
for `shipment` and `escrow`, the document id for `document`, and the user's
address for `identity` and `reputation`.

Symbols are built with `symbol_short!` where they fit its 9-character limit,
and `Symbol::new` where they do not (`registered`, `reputation`).

## Payload

**The payload is normally the entity's post-transition snapshot** — the same
`#[contracttype]` record the contract's own getter returns, after the change.
A consumer never has to read storage to learn the new state, and the payload
shape is one already-versioned type rather than a bespoke struct per event.
Events without a changed stored entity carry the result directly (for example,
the amount recovered by escrow's `swept` event).

Where a transition can go two ways it is still one event, and the payload's
`status` field says which way it went: `resolve_dispute` emits a single
`resolved`, not `completed`/`cancelled`.

## Actions

| Contract     | Actions |
|--------------|---------|
| `shipment`   | `created`, `updated`, `accepted`, `released`, `intransit`, `delivered`, `completed`, `disputed`, `resolved`, `cancelled`, `expired`, `initialized`, `admin_changed`, `admin_proposed`, `paused`, `unpaused` |
| `escrow`     | `funded`, `released`, `refunded`, `disputed`, `resolved`, `treasury`, `maxfee`, `swept`, `initialized`, `admin_changed`, `admin_proposed`, `paused`, `unpaused` |
| `document`   | `registered`, `verified`, `flagged`, `initialized`, `admin_changed`, `admin_proposed`, `paused`, `unpaused` |
| `identity`   | `registered`, `revoked`, `deregistered`, `updated`, `initialized`, `admin_changed`, `admin_proposed`, `paused`, `unpaused` |
| `reputation` | `registered`, `submitted`, `updated`, `initialized`, `admin_changed`, `admin_proposed`, `paused`, `unpaused` |

`identity` emits `revoked` only for an admin `revoke_identity` and
`deregistered` only for the wallet's own `deregister_identity`; both carry the
unbound `user_id_hash`, but indexers must not conflate a sanction with a
voluntary exit (#1856).

`shipment` emits `released` when a carrier withdraws an accepted job before
pickup (#1864); the shipment returns to `Created` and can be accepted by a
different carrier. Its payload is still the post-transition `Shipment`.

`reputation` is the one contract with two payload shapes: `submitted` carries
the new `RatingRecord`, while `registered` and `updated` carry the affected
user's `Reputation` aggregate. `submit_rating` emits both, because both
changed.

Escrow configuration/recovery events use purpose-specific payloads rather
than entity snapshots: `treasury` and `maxfee` carry the configured value;
`swept` uses the destination as its key and carries the recovered token amount.

## Testing events

`env.events().all()` in the test `Env` holds only the events of the **most
recent top-level invocation**. A call that returned an error leaves it empty,
and any further call clears it — read-only queries included. So read every
event a call produced before invoking the contract again. Each crate's
`src/test/mod.rs` has `emitted`, `emitted_key` and `no_events` helpers for
this.

## Upgrades

All five contracts emit `(subject, upgraded, contract address)` from `upgrade`.
Its payload is the new Wasm hash, since there is no entity record to snapshot.
