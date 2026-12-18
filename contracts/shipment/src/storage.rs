//! Storage accessors shared by the contract's entrypoint modules.

use common::{MAX_PAGE_SIZE, TTL_EXTEND_TO, TTL_THRESHOLD};
use soroban_sdk::{Address, Env, Vec};

use crate::errors::ShipmentError;
use crate::types::{DataKey, Dispute, Milestones, Shipment};

pub fn admin(env: &Env) -> Result<Address, ShipmentError> {
    env.storage()
        .instance()
        .get(&DataKey::Admin)
        .ok_or(ShipmentError::NotInitialized)
}

pub fn require_not_paused(env: &Env) -> Result<(), ShipmentError> {
    if env
        .storage()
        .instance()
        .get(&DataKey::Paused)
        .unwrap_or(false)
    {
        return Err(ShipmentError::Paused);
    }
    Ok(())
}

pub fn load(env: &Env, id: u64) -> Result<Shipment, ShipmentError> {
    env.storage()
        .persistent()
        .get(&DataKey::Shipment(id))
        .ok_or(ShipmentError::NotFound)
}

pub fn save(env: &Env, shipment: &Shipment) {
    env.storage()
        .persistent()
        .set(&DataKey::Shipment(shipment.id), shipment);
    env.storage().persistent().extend_ttl(
        &DataKey::Shipment(shipment.id),
        TTL_THRESHOLD,
        TTL_EXTEND_TO,
    );
}

pub fn next_id(env: &Env) -> u64 {
    let current: u64 = env
        .storage()
        .persistent()
        .get(&DataKey::Counter)
        .unwrap_or(0);
    let next = current + 1;
    env.storage().persistent().set(&DataKey::Counter, &next);
    env.storage()
        .persistent()
        .extend_ttl(&DataKey::Counter, TTL_THRESHOLD, TTL_EXTEND_TO);
    next
}

fn bump(env: &Env, key: &DataKey) {
    env.storage()
        .persistent()
        .extend_ttl(key, TTL_THRESHOLD, TTL_EXTEND_TO);
}

fn read_count(env: &Env, key: &DataKey) -> u32 {
    env.storage().persistent().get(key).unwrap_or(0u32)
}

fn write_count(env: &Env, key: &DataKey, count: u32) {
    if count == 0 {
        env.storage().persistent().remove(key);
    } else {
        env.storage().persistent().set(key, &count);
        bump(env, key);
    }
}

fn append_index(env: &Env, count_key: DataKey, make_item: impl Fn(u32) -> DataKey, id: u64) {
    let count = read_count(env, &count_key);
    let item_key = make_item(count);
    env.storage().persistent().set(&item_key, &id);
    bump(env, &item_key);
    write_count(env, &count_key, count + 1);
}

fn remove_index(env: &Env, count_key: DataKey, make_item: impl Fn(u32) -> DataKey, id: u64) {
    let count = read_count(env, &count_key);
    if count == 0 {
        return;
    }
    let mut idx: Option<u32> = None;
    let mut i: u32 = 0;
    while i < count {
        let k = make_item(i);
        let v: Option<u64> = env.storage().persistent().get(&k);
        if v == Some(id) {
            idx = Some(i);
            break;
        }
        i += 1;
    }
    let Some(pos) = idx else { return; };
    let last = count - 1;
    if pos != last {
        let last_key = make_item(last);
        if let Some(last_val) = env.storage().persistent().get::<_, u64>(&last_key) {
            let pos_key = make_item(pos);
            env.storage().persistent().set(&pos_key, &last_val);
            bump(env, &pos_key);
        }
        env.storage().persistent().remove(&make_item(last));
    } else {
        env.storage().persistent().remove(&make_item(pos));
    }
    write_count(env, &count_key, last);
}

fn page_index(
    env: &Env,
    count_key: DataKey,
    make_item: impl Fn(u32) -> DataKey,
    offset: u32,
    limit: u32,
) -> Vec<u64> {
    let limit = limit.min(MAX_PAGE_SIZE);
    let mut out = Vec::new(env);
    let count = read_count(env, &count_key);
    if offset >= count {
        return out;
    }
    let end = offset.saturating_add(limit).min(count);
    let mut i = offset;
    while i < end {
        let k = make_item(i);
        if let Some(v) = env.storage().persistent().get::<_, u64>(&k) {
            out.push_back(v);
        }
        i += 1;
    }
    out
}

pub fn append_shipper(env: &Env, shipper: &Address, id: u64) {
    let s = shipper.clone();
    append_index(env, DataKey::ShipperCount(s.clone()), move |i| DataKey::ShipperItem(s.clone(), i), id);
}

pub fn append_carrier(env: &Env, carrier: &Address, id: u64) {
    let c = carrier.clone();
    append_index(env, DataKey::CarrierCount(c.clone()), move |i| DataKey::CarrierItem(c.clone(), i), id);
}

pub fn append_open(env: &Env, id: u64) {
    append_index(env, DataKey::OpenCount, |i| DataKey::OpenItem(i), id);
}

pub fn remove_open(env: &Env, id: u64) {
    remove_index(env, DataKey::OpenCount, |i| DataKey::OpenItem(i), id);
}

pub fn page_shipper(env: &Env, shipper: &Address, offset: u32, limit: u32) -> Vec<u64> {
    let s = shipper.clone();
    page_index(env, DataKey::ShipperCount(s.clone()), move |i| DataKey::ShipperItem(s.clone(), i), offset, limit)
}

pub fn page_carrier(env: &Env, carrier: &Address, offset: u32, limit: u32) -> Vec<u64> {
    let c = carrier.clone();
    page_index(env, DataKey::CarrierCount(c.clone()), move |i| DataKey::CarrierItem(c.clone(), i), offset, limit)
}

pub fn page_open(env: &Env, offset: u32, limit: u32) -> Vec<u64> {
    page_index(env, DataKey::OpenCount, |i| DataKey::OpenItem(i), offset, limit)
}

pub fn remove_carrier(env: &Env, carrier: &Address, id: u64) {
    let c = carrier.clone();
    remove_index(env, DataKey::CarrierCount(c.clone()), move |i| DataKey::CarrierItem(c.clone(), i), id);
}

/// Clear a shipment's carrier assignment and its reverse index entry.
///
/// Both routes to `Cancelled` and the carrier's `withdraw_acceptance` (#1864)
/// must use this (#1677, #1855): leaving either the `carrier` field or
/// `CarrierList(carrier)` in place keeps the ex-carrier a live `is_party` who
/// can still be handed cancelled jobs by `get_shipments_by_carrier` and
/// authorise document uploads.
pub fn unassign_carrier(env: &Env, shipment: &mut Shipment) {
    if let Some(carrier) = shipment.carrier.take() {
        remove_carrier(env, &carrier, shipment.id);
    }
}

/// The dispute record for a shipment, if one has been raised (#1863).
pub fn dispute(env: &Env, shipment_id: u64) -> Result<Dispute, ShipmentError> {
    env.storage()
        .persistent()
        .get(&DataKey::Dispute(shipment_id))
        .ok_or(ShipmentError::NotFound)
}

pub fn store_dispute(env: &Env, shipment_id: u64, dispute: &Dispute) {
    let key = DataKey::Dispute(shipment_id);
    env.storage().persistent().set(&key, dispute);
    env.storage().persistent().extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
}

/// Milestone timestamps for a shipment, zero-filled when none were recorded
/// (e.g. for a shipment created before milestones existed) (#1865).
pub fn milestones(env: &Env, shipment_id: u64) -> Milestones {
    env.storage()
        .persistent()
        .get(&DataKey::Milestones(shipment_id))
        .unwrap_or_default()
}

pub fn store_milestones(env: &Env, shipment_id: u64, milestones: &Milestones) {
    let key = DataKey::Milestones(shipment_id);
    env.storage().persistent().set(&key, milestones);
    env.storage().persistent().extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
}


