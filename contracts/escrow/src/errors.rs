use soroban_sdk::contracterror;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum EscrowError {
    NotInitialized = 1,
    AlreadyInitialized = 2,
    NotFound = 3,
    AlreadyFunded = 4,
    NotFunded = 5,
    InvalidStatus = 6,
    Unauthorized = 7,
    InvalidAmount = 8,
    InsufficientBalance = 9,
    Paused = 10,
    /// The shipper and carrier are the same address.
    ///
    /// Distinct from `InvalidAmount` so a caller can tell a bad amount from a
    /// structurally invalid escrow: this one can never become valid, because the
    /// parties are fixed at funding time (issue #1675).
    InvalidParties = 11,
    /// The linked shipment contract could not be queried or its response
    /// could not be decoded — a deployment/ABI problem, not bad input.
    ShipmentLookupFailed = 12,
    /// The shipment exists but is not in `Accepted` state.
    ShipmentNotAccepted = 13,
    /// `carrier` does not match the shipment's assigned carrier.
    CarrierMismatch = 14,
    /// `amount` does not match `Shipment.price`.
    AmountMismatch = 15,
    /// Funds are still held in the current token, so it cannot be replaced.
    EscrowsOutstanding = 16,
    /// The caller-supplied shipper is not the shipment's recorded shipper.
    ShipperMismatch = 17,
    /// The cancellation fee exceeds the configured maximum.
    FeeExceedsMaximum = 18,
    /// The configured maximum fee exceeds the contract's hard ceiling.
    FeeLimitTooHigh = 19,
    /// A getter was called with a shipment id that was never funded, so there
    /// is no escrow record to read (issue #2022).
    EscrowNotFound = 20,
}
