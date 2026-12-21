use soroban_sdk::{contracttype, Address};

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum EscrowStatus {
    /// Declared for a potential future two-step create-then-fund flow.
    ///
    /// **Currently unused:** `funding::fund` is the only place an
    /// `EscrowRecord` is ever constructed, and it sets `status: Funded`
    /// immediately — there is no `create_escrow` entrypoint that would
    /// produce a `Pending` record. This variant is retained for ABI
    /// stability (removing it would change the on-chain encoding of the
    /// enum) but must not be matched as a valid live state anywhere in
    /// the contract logic until a two-step flow is intentionally added.
    Pending,
    /// Funds are held in the contract.
    Funded,
    /// Payment released to carrier — shipment completed.
    Released,
    /// Funds returned to shipper — shipment cancelled.
    Refunded,
    /// In dispute — awaiting admin resolution.
    Disputed,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct EscrowRecord {
    pub shipment_id: u64,
    pub shipper: Address,
    pub carrier: Address,
    /// Amount of tokens held (in the token's base unit, e.g. stroops for XLM).
    pub amount: i128,
    pub status: EscrowStatus,
    pub funded_at: u64,
    pub settled_at: u64,
}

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
