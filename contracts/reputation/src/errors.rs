use soroban_sdk::contracterror;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum ReputationError {
    NotInitialized = 1,
    AlreadyInitialized = 2,
    UserNotFound = 3,
    UserAlreadyRegistered = 4,
    InvalidScore = 5,
    AlreadyRatedShipment = 6,
    CannotRateSelf = 7,
    Unauthorized = 8,
    UserTypeMismatch = 9,
    RatingNotFound = 10,
    Paused = 11,
    /// `accept_admin`/`cancel_admin` was called with no handover pending.
    NoPendingAdmin = 12,
    /// This (shipment, user) has already been counted for stats (issue #2033).
    AlreadyCounted = 13,
    /// User type cannot be changed after history exists (issue #2035).
    UserTypeLocked = 14,
    /// Rating is only allowed for a completed shipment with valid parties (issue #2034).
    InvalidShipmentState = 15,
}
