# Escrow Contract

## Purpose

Holds the shipper's payment in the contract for the duration of a shipment
and releases it to the carrier on completion, refunds it on cancellation, or
hands it to the admin to split on a dispute. Tokens are held in a SEP-41
token contract (e.g. the Stellar native-XLM wrapper) configured at
initialisation.

## Entrypoints

| Entrypoint | Who may call | What it does |
|---|---|---|
| `initialize(admin, token_contract)` | Anyone, once | Sets admin, pause flag and token contract. |
| `propose_admin(current_admin, new_admin)` | Current admin | Starts a two-step admin handover. |
| `accept_admin(new_admin)` | Proposed admin | Completes the handover; requires the new admin's signature. |
| `cancel_admin(current_admin)` | Current admin | Withdraws a pending proposal. |
| `pause(admin)` / `unpause(admin)` | Admin | Blocks / unblocks state mutation. |
| `set_shipment_contract(shipment_contract)` | Admin | Repoints the shipment contract this escrow tracks. |
| `set_token_contract(new_token)` | Admin | Repoints the held token (only while no escrow is funded). |
| `set_treasury(treasury)` | Admin | Sets the address that receives cancellation fees. |
| `get_treasury()` | Read-only | Returns the configured fee recipient (the admin before it is set). |
| `set_max_fee_bps(max_fee_bps)` | Admin | Sets the cancellation fee ceiling, up to 2,500 bps (25%). |
| `get_max_fee_bps()` | Read-only | Returns the cancellation fee ceiling (2,500 bps by default). |
| `fund_escrow(shipper, shipment_id, carrier, amount)` | Shipper | Locks `amount` tokens for the shipment; creates the record as `Funded`. |
| `release_payment(shipment_id)` | Settlement authority (admin) | Releases a `Funded` escrow to the carrier. |
| `refund_payment(shipment_id)` | Settlement authority (admin) | Refunds a `Funded` escrow to the shipper. |
| `refund_payment_with_fee(shipment_id, fee_amount)` | Settlement authority (admin) | Refunds and retains `fee_amount` for the platform treasury, capped by `get_max_fee_bps()`. |
| `raise_dispute(caller, shipment_id)` | Shipper or carrier | Marks the escrow `Disputed` so no payout happens. |
| `resolve_dispute(shipment_id, release_to_carrier)` | Admin | All-or-nothing resolution: pays the carrier or refunds the shipper. Kept for ABI compatibility. |
| `resolve_dispute_split(shipment_id, carrier_amount)` | Admin | Settles a `Disputed` escrow with any split: `carrier_amount` to the carrier, the remainder to the shipper. |
| `get_escrow(shipment_id)` | Read-only | Returns the `EscrowRecord`. |
| `get_settlement_fee(shipment_id)` | Read-only | Fee retained the last time this escrow settled as a partial refund. |
| `get_disputed_at(shipment_id)` | Read-only | Ledger timestamp the dispute was raised at (`0` if never disputed; `EscrowNotFound` for an unknown id). |
| `get_dispute_split(shipment_id)` | Read-only | Carrier share of the last partial dispute settlement. |
| `get_admin()` | Read-only | Admin address. |
| `get_balance()` | Read-only | **Pooled** token balance of the contract (all live escrows plus dust/direct transfers), not one escrow's funds. |
| `get_total_locked()` | Read-only | Sum of amounts in all `Funded`/`Disputed` escrows; `get_balance() >= get_total_locked()` is the reconciliation invariant. |
| `sweep_excess(to)` | Admin | Transfers only the balance above `get_total_locked()` to `to` and emits a `swept` event. |

Statuses: `Pending` (declared, currently unused — see `types.rs`),
`Funded`, `Released`, `Refunded`, `Disputed`.

## Errors

| Code | Variant | Meaning |
|---|---|---|
| 1 | `NotInitialized` | The contract has never been initialised. |
| 2 | `AlreadyInitialized` | `initialize` was called a second time. |
| 3 | `NotFound` | No escrow with that shipment id. |
| 4 | `AlreadyFunded` | The escrow is already funded. |
| 5 | `NotFunded` | The escrow is not in `Funded` state. |
| 6 | `InvalidStatus` | The transition is not allowed from the current status. |
| 7 | `Unauthorized` | The caller is not authorised (non-party, non-admin). |
| 8 | `InvalidAmount` | Amount is non-positive, a fee is negative or ≥ the escrow, or a dispute split is out of range. |
| 9 | `InsufficientBalance` | The contract's token balance cannot cover the payout. |
| 10 | `Paused` | The contract is paused and the call mutates state. |
| 11 | `InvalidParties` | Shipper and carrier are the same address. |
| 12 | `ShipmentLookupFailed` | The linked shipment contract could not be read/decoded. |
| 13 | `ShipmentNotAccepted` | The shipment is not `Accepted`. |
| 14 | `CarrierMismatch` | The supplied carrier is not the shipment's carrier. |
| 15 | `AmountMismatch` | The supplied amount differs from `Shipment.price`. |
| 17 | `ShipperMismatch` | The supplied shipper is not the shipment's recorded shipper. |
| 18 | `FeeExceedsMaximum` | The cancellation fee exceeds the configured basis-point ceiling. |
| 19 | `FeeLimitTooHigh` | The configured maximum exceeds the hard 2,500 bps ceiling. |

## Storage keys

| Key | Scope | Value |
|---|---|---|
| `Escrow(u64)` | Persistent | `EscrowRecord` keyed by shipment id |
| `EscrowFee(u64)` | Persistent | Fee retained at last partial-refund settlement |
| `DisputedAt(u64)` | Persistent | Ledger timestamp the dispute was raised |
| `Admin` | Instance | Settlement authority |
| `Treasury` | Instance | Platform fee recipient; defaults to `Admin` when unset |
| `MaxFeeBps` | Instance | Cancellation fee ceiling; defaults to 2,500 bps |
| `EscrowSplit(u64)` | Persistent | Carrier share at last partial dispute settlement |
| `TokenContract` | Instance | SEP-41 token holding the funds |
| `ShipmentContract` | Instance | Shipment contract this escrow is wired to |
| `TotalLocked` | Instance | Sum of unsettled escrow amounts (#1862) |
| `Paused` | Instance | Pause flag |

## Events

Emitted per [`../EVENTS.md`](../EVENTS.md): `(escrow, <action>, shipment id)`
with the full post-transition `EscrowRecord` as payload.

Actions: `funded`, `released`, `refunded`, `disputed`, `resolved`, plus
`treasury` (payload: the new fee recipient), `maxfee` (payload: the new
maximum in basis points), and `swept` (key: destination, payload: amount
recovered) for their corresponding admin operations.

## Trust assumptions

- **Funds are held by the contract**, not by any operator; payouts only
  happen through the settlement entrypoints.
- The **admin is the settlement authority**: `release_payment`,
  `refund_payment`, `refund_payment_with_fee` and `resolve_dispute` are
  admin-gated (`require_settlement_authority`). Cancellation fees are paid
  to the separate, configurable **treasury**, so rotating the admin key does
  not redirect platform revenue.
- The **shipper** controls funding and can only cause a dispute as a party;
  the **carrier** cannot pull funds, only dispute.
- The escrow trusts the **shipment contract's** status as the business
  trigger for settlement; `set_shipment_contract` lets an admin re-wire it
  after a redeploy. When that link is set, `fund_escrow` also verifies the
  shipment is `Accepted` and that the shipper, carrier, and amount match the shipment;
  with no link, funding is a trusted/off-chain operation and those checks are
  skipped (issue #1861).
- Pausing stops funding and settlement alike, so a paused contract holds
  funds in place until the admin unpauses (see
  [`SECURITY-MODEL.md`](../SECURITY-MODEL.md)).
