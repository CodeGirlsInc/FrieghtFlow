# Shipment Contract

## Purpose

Owns the freight shipment lifecycle: a shipper posts a load, a carrier
accepts it, moves it, marks it delivered, and the shipper confirms — which
is the signal the escrow contract settles on. Disputes are raised by a
party and resolved by the admin. Status transitions are validated against a
fixed table, so the state machine is the source of truth for every other
contract and for the backend.

## Entrypoints

| Entrypoint | Who may call | What it does |
|---|---|---|
| `initialize(admin)` | Anyone, once | Sets the admin and clears the paused flag. |
| `propose_admin(current_admin, new_admin)` | Current admin | Starts a two-step admin handover. |
| `accept_admin(new_admin)` | Proposed admin | Completes the handover; requires the new admin's signature. |
| `cancel_admin(current_admin)` | Current admin | Withdraws a pending proposal. |
| `set_identity_contract(admin, identity_contract)` / `get_identity_contract()` | Admin / read-only | Optional link. While set, `accept_shipment` requires `verify_identity(carrier)`. |
| `set_escrow_contract(admin, escrow_contract)` / `get_escrow_contract()` | Admin / read-only | Optional link. While set, `mark_in_transit` requires a `Funded` escrow. |
| `set_reputation_contract(admin, reputation_contract)` / `get_reputation_contract()` | Admin / read-only | Optional link. While set, completion and dispute resolution report stats for the parties. |
| `pause(admin)` / `unpause(admin)` | Admin | Blocks / unblocks state mutation. |
| `create_shipment(shipper, origin, destination, cargo_description, weight_kg, price, expires_at)` | Shipper | Creates a `Created` shipment and returns its id. `expires_at` is an optional ledger timestamp. |
| `update_shipment(...)` | Shipper | Edits terms while the shipment is still `Created`. |
| `accept_shipment(carrier, shipment_id)` | Carrier | Moves `Created → Accepted` and records the carrier. |
| `withdraw_acceptance(carrier, shipment_id)` | Assigned carrier | Releases an `Accepted` job back to `Created` before pickup (#1864). |
| `mark_in_transit(carrier, shipment_id)` | Carrier | Moves `Accepted → InTransit`. |
| `mark_delivered(carrier, shipment_id)` | Carrier | Moves `InTransit → Delivered`. |
| `confirm_delivery(shipper, shipment_id)` | Shipper | Moves `Delivered → Completed`, the signal for payment release. |
| `cancel_shipment(shipper, shipment_id)` | Shipper | Cancels from `Created` or `Accepted` only. |
| `expire_shipment(shipment_id)` | Anyone | Cancels a `Created` or `Accepted` shipment once `expires_at` has passed. |
| `raise_dispute(caller, shipment_id, reason_hash)` | Shipper or carrier | Moves the shipment into `Disputed` and records who/why. `reason_hash` is `Option<BytesN<32>>` (#1863). |
| `resolve_dispute(shipment_id, resolve_as_completed)` | Admin | Resolves a dispute as completed or cancelled. |
| `get_shipment(shipment_id)` | Read-only | Returns the full `Shipment` record. |
| `get_dispute(shipment_id)` | Read-only | Raiser, timestamp and optional reason hash of the dispute (#1863). |
| `get_milestones(shipment_id)` | Read-only | Accepted / in-transit / delivered / completed timestamps (`0` = not reached) (#1865). |
| `get_shipments_by_shipper(shipper, offset, limit)` | Read-only | Paginated list of the shipper's shipment ids. |
| `get_shipments_by_carrier(carrier, offset, limit)` | Read-only | Paginated list of the carrier's shipment ids. |
| `get_open_shipments(offset, limit)` | Read-only | Paginated list of shipments still in `Created`. |
| `get_total_shipments()` | Read-only | Number of shipments ever created. |

Statuses: `Created`, `Accepted`, `InTransit`, `Delivered`, `Completed`,
`Disputed`, `Cancelled`.

## Validation bounds

`create_shipment` and `update_shipment` share one validator
(`shipper::validate_terms`) and the same constants, so the limits are defined
once and cannot drift apart:

| Constant | Value | Applies to |
|---|---|---|
| `MAX_WEIGHT_KG` | 1 000 000 | `weight_kg` (upper bound; 0 is rejected) |
| `MAX_LOCATION_LEN` | 255 | `origin`, `destination` (both also non-empty) |
| `MAX_CARGO_LEN` | 1 024 | `cargo_description` (also non-empty) |

Off-chain clients should use these values as the source of truth when
validating shipment terms before submitting.

Both paths into `Cancelled` — `cancel_shipment` and
`resolve_dispute(..., false)` — call the same `storage::unassign_carrier`
helper. The `carrier` field is cleared and the id removed from
`CarrierList(carrier)`, so a cancelled job is not returned by
`get_shipments_by_carrier` and the ex-carrier is no longer `is_party` (and so
cannot authorise document uploads on it). Audit history stays in the
`resolved` / `cancelled` event; it is deliberately not kept in the live
record as a usable assignment (#1855).

`Dispute` and `Milestones` live under their own `DataKey`s rather than as new
`Shipment` fields, so the `Shipment` encoding, getters and event payloads keep
their existing ABI. `get_milestones` is zero-filled for shipments created
before these timestamps existed; individual transition times survive later
status changes because only the dedicated record is written per transition.

## Errors

| Code | Variant | Meaning |
|---|---|---|
| 1 | `NotInitialized` | The contract has never been initialised. |
| 2 | `AlreadyInitialized` | `initialize` was called a second time. |
| 3 | `NotFound` | No shipment with that id. |
| 4 | `Unauthorized` | The caller is not the admin for an admin-only call. |
| 5 | `InvalidStatus` | The transition is not allowed from the current status. |
| 6 | `InvalidInput` | A field failed validation (empty string, bad range). |
| 7 | `NotCarrier` | The caller is not the assigned carrier. |
| 8 | `NotShipper` | The caller is not the posting shipper. |
| 9 | `Paused` | The contract is paused and the call mutates state. |
| 10 | `SelfDealing` | Shipper and carrier would be the same address. |

## Storage keys

| Key | Scope | Value |
|---|---|---|
| `Counter` | Persistent | Last assigned shipment id |
| `Shipment(u64)` | Persistent | `Shipment` record |
| `ShipperList(Address)` | Persistent | `Vec<u64>` of the shipper's ids |
| `CarrierList(Address)` | Persistent | `Vec<u64>` of the carrier's ids |
| `OpenList` | Persistent | `Vec<u64>` of shipments still in `Created` |
| `Admin` | Instance | Current admin address |
| `Paused` | Instance | Pause flag |

## Events

Emitted per [`../EVENTS.md`](../EVENTS.md): `(shipment, <action>, shipment id)`
with the full post-transition `Shipment` as payload.

Actions: `created`, `updated`, `accepted`, `intransit`, `delivered`,
`completed`, `disputed`, `resolved`, `cancelled`.

## Trust assumptions

- **Shipper and carrier** each act only through their own signature and only
  on their own side of the shipment; `SelfDealing` blocks one address from
  playing both roles, which would manufacture completed jobs and pollute
  reputation signals.
- The **admin** resolves disputes and pauses the contract; it does not
  rewrite shipment fields directly.
- The escrow contract trusts this contract's status transitions as the
  trigger for release/refund, so any change to the transition table changes
  how money moves.
- Prices are in stroops (1 XLM = 10,000,000 stroops); the contract never
  touches tokens itself.
