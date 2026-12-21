use soroban_sdk::contracttype;

pub use common::escrow::{EscrowRecord, EscrowStatus};

#[contracttype]
#[derive(Clone)]
pub enum DataKey {
    TokenContract,
    ShipmentContract,
    /// `Address` → the proposed new admin awaiting acceptance (two-step
    /// handover, [`crate::contract::propose_admin`]/`accept_admin`).
    PendingAdmin,
    Escrow(u64), // shipment_id → EscrowRecord
    /// shipment_id → the fee (in base units) that was retained by the
    /// platform the last time this escrow was settled as a partial refund.
    ///
    /// Held under its own key rather than as a field on [`EscrowRecord`]
    /// for the same reason `EscrowStatus::Pending` is retained unused:
    /// adding a field to `EscrowRecord` would change the on-chain encoding
    /// of the value returned by `get_escrow` and of every event payload,
    /// breaking already-deployed clients for no gain. `DataKey` is never
    /// part of the ABI, so a new variant here is free.
    EscrowFee(u64),
    /// shipment_id → the amount paid to the carrier when an admin settles a
    /// dispute with [`crate::settlement::resolve_dispute_split`]. The shipper
    /// receives `record.amount - value`. Stored under its own key so the
    /// `EscrowRecord` encoding stays unchanged.
    EscrowSplit(u64),
    /// Sum of the amounts in every `Funded` or `Disputed` escrow. Kept in
    /// instance storage so `get_total_locked` is a single read, independent
    /// of how many escrows exist. `get_balance` remains the pooled token
    /// balance; this counter is the reconciled, per-escrow figure (#1862).
    TotalLocked,
    Paused,
    /// shipment_id → ledger timestamp at which the dispute was raised.
    ///
    /// Kept under its own key (like [`DataKey::EscrowFee`]) so the encoding of
    /// [`EscrowRecord`] and every event payload stays unchanged.
    DisputedAt(u64),
    /// Address that receives cancellation fees.
    ///
    /// Kept alongside `Admin`; the storage accessor falls back to the admin
    /// when unset, so an escrow deployed before this key existed keeps paying
    /// fees to the admin until `set_treasury` is called.
    Treasury,
    /// Maximum cancellation fee as a percentage in basis points.
    MaxFeeBps,
}
