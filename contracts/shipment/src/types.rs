//! Shipment records and the storage keys this contract owns.

use soroban_sdk::{contracttype, Address, BytesN};

// The record and its status are shared with every crate that decodes them
// (notably `document`); `common` holds the single definition.
pub use common::shipment::{Shipment, ShipmentStatus};

/// Who raised a dispute, when, and an optional hash of the off-chain reason.
///
/// Stored under its own key (`DataKey::Dispute`) so adding these fields does
/// not change the `Shipment` encoding used by every event payload (#1863).
#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct Dispute {
    pub raised_by: Address,
    pub raised_at: u64,
    pub reason_hash: Option<BytesN<32>>,
}

/// Lifecycle timestamps that would otherwise be overwritten by `updated_at`.
/// `0` means the transition has not happened yet (#1865).
#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct Milestones {
    pub accepted_at: u64,
    pub in_transit_at: u64,
    pub delivered_at: u64,
    pub completed_at: u64,
}

impl Default for Milestones {
    fn default() -> Self {
        Self {
            accepted_at: 0,
            in_transit_at: 0,
            delivered_at: 0,
            completed_at: 0,
        }
    }
}

#[contracttype]
#[derive(Clone)]
pub enum DataKey {
    Counter,
    Shipment(u64),
    /// Legacy full-list key kept only for migration awareness; new writes use
    /// the paged count+item layout below (issue #2027).
    ShipperList(Address),
    /// Legacy full-list key kept only for migration awareness.
    CarrierList(Address),
    /// `shipment_id` → [`Dispute`], written only when a dispute is raised.
    Dispute(u64),
    /// `shipment_id` → [`Milestones`], written on accept/pickup/delivery/confirm.
    Milestones(u64),
    /// Optional address of the identity contract. When set, [`crate::carrier::accept`]
    /// requires `verify_identity(carrier)` to return true before a carrier may
    /// accept a shipment (issue #2029). Admin-set via [`crate::contract::set_identity_contract`].
    IdentityContract,
    /// `Address` → the proposed new admin awaiting acceptance (two-step
    /// handover, [`crate::contract::propose_admin`]/`accept_admin`).
    PendingAdmin,
    /// Legacy full-list key kept only for migration awareness.
    OpenList,
    /// Optional escrow contract address. When set, `mark_in_transit` requires
    /// the escrow to be Funded (issue #2031).
    EscrowContract,
    /// Optional reputation contract address. When set, delivery/dispute
    /// resolution reports completion stats (issue #2030).
    ReputationContract,
    /// Paged index: number of shipment IDs for a shipper.
    ShipperCount(Address),
    /// Paged index: shipment ID at position for a shipper.
    ShipperItem(Address, u32),
    /// Paged index: number of shipment IDs for a carrier.
    CarrierCount(Address),
    /// Paged index: shipment ID at position for a carrier.
    CarrierItem(Address, u32),
    /// Paged index: number of open (Created) shipment IDs.
    OpenCount,
    /// Paged index: open shipment ID at position.
    OpenItem(u32),
}
