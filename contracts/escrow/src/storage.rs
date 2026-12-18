//! Storage accessors shared by the contract's entrypoint modules.

use common::{require_admin, require_not_paused, set_paused, TTL_LEDGERS};
use soroban_sdk::{token, Address, Env};

use crate::errors::EscrowError;
use crate::types::{DataKey, EscrowRecord};

pub const DEFAULT_MAX_FEE_BPS: u32 = 2_500;
pub const HARD_MAX_FEE_BPS: u32 = 2_500;

/// Reads the stored admin address (delegates to [`common::admin`] so the
/// admin key lives in `common` once).
pub fn admin(env: &Env) -> Result<Address, EscrowError> {
    common::require_admin(env, EscrowError::NotInitialized)
}

/// Requires that the contract is not paused (delegates to
/// [`common::require_not_paused`] so the pause key lives in `common` once).
pub fn require_not_paused(env: &Env) -> Result<(), EscrowError> {
    common::require_not_paused(env, EscrowError::Paused)
}

/// Address that receives cancellation fees.
///
/// Falls back to the admin when `DataKey::Treasury` is unset, which keeps
/// escrows deployed before the key existed working (and paying fees to the
/// same recipient as before) until an admin calls `set_treasury`.
pub fn treasury(env: &Env) -> Result<Address, EscrowError> {
    if let Some(treasury) = env.storage().instance().get(&DataKey::Treasury) {
        return Ok(treasury);
    }
    common::admin(env).ok_or(EscrowError::NotInitialized)
}

pub fn max_fee_bps(env: &Env) -> u32 {
    env.storage()
        .instance()
        .get(&DataKey::MaxFeeBps)
        .unwrap_or(DEFAULT_MAX_FEE_BPS)
}

pub fn token(env: &Env) -> Result<token::Client<'_>, EscrowError> {
    let token_addr: Address = env
        .storage()
        .instance()
        .get(&DataKey::TokenContract)
        .ok_or(EscrowError::NotInitialized)?;
    Ok(token::Client::new(env, &token_addr))
}

pub fn load(env: &Env, shipment_id: u64) -> Result<EscrowRecord, EscrowError> {
    env.storage()
        .persistent()
        .get(&DataKey::Escrow(shipment_id))
        .ok_or(EscrowError::NotFound)
}

pub fn store(env: &Env, record: &EscrowRecord) {
    env.storage()
        .persistent()
        .set(&DataKey::Escrow(record.shipment_id), record);
    env.storage().persistent().extend_ttl(
        &DataKey::Escrow(record.shipment_id),
        TTL_LEDGERS,
        TTL_LEDGERS,
    );
}

/// The fee (in base units) retained by the platform the last time this
/// escrow was settled as a partial refund, or `0` when it has never been
/// settled that way (or not settled at all).
pub fn settlement_fee(env: &Env, shipment_id: u64) -> i128 {
    env.storage()
        .persistent()
        .get(&DataKey::EscrowFee(shipment_id))
        .unwrap_or(0)
}

/// Record the fee retained by a partial refund. Called only on the
/// settlement path that actually splits the funds, so a full refund or a
/// release never leaves a fee behind.
pub fn store_settlement_fee(env: &Env, shipment_id: u64, fee: i128) {
    if fee <= 0 {
        return;
    }
    let key = DataKey::EscrowFee(shipment_id);
    env.storage().persistent().set(&key, &fee);
    env.storage()
        .persistent()
        .extend_ttl(&key, TTL_LEDGERS, TTL_LEDGERS);
}

/// The ledger timestamp at which `shipment_id` was disputed, or `0` when it
/// has never been disputed.
pub fn disputed_at(env: &Env, shipment_id: u64) -> u64 {
    env.storage()
        .persistent()
        .get(&DataKey::DisputedAt(shipment_id))
        .unwrap_or(0)
}

/// Record when a dispute was raised. Called once, on the
/// `Funded → Disputed` transition.
pub fn store_disputed_at(env: &Env, shipment_id: u64, when: u64) {
    let key = DataKey::DisputedAt(shipment_id);
    env.storage().persistent().set(&key, &when);
    env.storage()
        .persistent()
        .extend_ttl(&key, TTL_LEDGERS, TTL_LEDGERS);
}

/// Carrier amount chosen the last time a disputed escrow was split, or `0`
/// when it has not been split (or the carrier received nothing).
pub fn dispute_split(env: &Env, shipment_id: u64) -> i128 {
    env.storage()
        .persistent()
        .get(&DataKey::EscrowSplit(shipment_id))
        .unwrap_or(0)
}

/// Records a partial dispute settlement alongside the escrow record.
pub fn store_dispute_split(env: &Env, shipment_id: u64, carrier_amount: i128) {
    let key = DataKey::EscrowSplit(shipment_id);
    env.storage().persistent().set(&key, &carrier_amount);
    env.storage()
        .persistent()
        .extend_ttl(&key, TTL_LEDGERS, TTL_LEDGERS);
}

/// Address of the linked shipment contract, when one has been configured.
pub fn shipment_contract(env: &Env) -> Option<Address> {
    env.storage().instance().get(&DataKey::ShipmentContract)
}

/// Sum of the amounts still held for `Funded`/`Disputed` escrows (#1862).
/// Defaults to `0` for contracts deployed before this counter existed.
pub fn total_locked(env: &Env) -> i128 {
    env.storage()
        .instance()
        .get(&DataKey::TotalLocked)
        .unwrap_or(0)
}

/// Add a newly funded escrow to the locked total.
pub fn add_locked(env: &Env, amount: i128) {
    let next = total_locked(env) + amount;
    env.storage().instance().set(&DataKey::TotalLocked, &next);
}

/// Remove a settled escrow from the locked total. `saturating_sub` keeps the
/// counter at zero even for an inconsistent legacy state, rather than
/// poisoning every later funding operation with a negative baseline.
pub fn release_locked(env: &Env, amount: i128) {
    let next = total_locked(env).saturating_sub(amount);
    if next == 0 {
        env.storage().instance().remove(&DataKey::TotalLocked);
    } else {
        env.storage().instance().set(&DataKey::TotalLocked, &next);
    }
}

/// Settlement requires the platform admin's authorisation.
///
/// `DataKey::ShipmentContract` records the contract that may settle an escrow
/// atomically, but it deliberately does **not** gate settlement here. This
/// function used to return as soon as a shipment contract was configured and
/// never evaluated `admin.require_auth()`, which silently revoked the admin's
/// settlement authority the moment `set_shipment_contract` was called — while
/// `set_shipment_contract`'s own doc comment claimed the admin "remains
/// supported for custody-model compatibility". The backend settles with the
/// admin key, so enabling the link broke every backend settlement path, and an
/// admin could no longer rescue funds if the shipment contract misbehaved.
///
/// # Why this is admin-only rather than "admin OR shipment contract"
///
/// The obvious policy is "either authority is enough", and it cannot be
/// expressed with the current SDK. `Address::require_auth` *accumulates*
/// requirements, so calling it on both the admin and the shipment contract
/// demands both signatures and breaks the backend path just as badly. Choosing
/// between them needs to know who is actually invoking, and `Env::invoker` was
/// removed in soroban-sdk 22. Requiring the admin is therefore the only
/// encoding that fails safe: it restores the path that works today and never
/// silently removes an authority that something depends on.
///
/// Supporting atomic cross-contract settlement needs either separate
/// admin- and contract-authorised entrypoints, or invoker detection once the SDK
/// exposes it again. That is a policy decision for the maintainers, not something
/// to smuggle in as a storage-layer change.
pub fn require_settlement_authority(env: &Env) -> Result<(), EscrowError> {
    admin(env)?.require_auth();
    Ok(())
}
