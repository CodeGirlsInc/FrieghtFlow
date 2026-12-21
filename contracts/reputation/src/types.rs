use soroban_sdk::{contracttype, Address};

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum UserType {
    Carrier,
    Shipper,
}

/// Reputation profile stored per user address.
#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct Reputation {
    pub user: Address,
    pub user_type: UserType,
    pub total_completed: u32,
    /// Sum of all rating scores × 100 (for fixed-point average).
    pub total_rating_points: u64,
    pub rating_count: u64,
    /// On-time deliveries (carriers only).
    pub on_time_count: u32,
    /// Late deliveries (carriers only).
    pub late_count: u32,
    /// Successful shipments (shippers only).
    pub success_count: u32,
    /// Cancelled shipments (shippers only).
    pub cancel_count: u32,
    /// `total_rating_points / rating_count` — 500 = 5.00 stars.
    pub average_rating: u32,
    pub last_updated: u64,
}

/// A single rating record.
#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct RatingRecord {
    pub id: u64,
    pub shipment_id: u64,
    pub rater: Address,
    pub rated: Address,
    /// Raw score 1-5.
    pub score: u32,
    pub timestamp: u64,
}

#[contracttype]
#[derive(Clone)]
pub enum DataKey {
    AuthorizedContract, // Shipment contract allowed to call update_stats
    RatingCounter,
    Reputation(Address),
    Rating(u64),
    ShipmentRaters(u64), // Vec<Address> — who has already rated this shipment
    /// `Address` → the proposed new admin awaiting acceptance (two-step
    /// handover, [`crate::contract::propose_admin`]/`accept_admin`).
    PendingAdmin,
    /// rated address → Vec<u64> of rating ids received by that user.
    ///
    /// Kept as a separate index so a user's reviews are listable without
    /// scanning every rating id. Maintained on submit and void.
    RatingsFor(Address),
    /// (shipment_id, user) -> true once stats were counted (idempotency, #2033).
    ShipmentCounted(u64, Address),
}
