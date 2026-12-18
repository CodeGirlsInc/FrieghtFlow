//! Submitting 1-5 star ratings for completed shipments.

use common::TTL_LEDGERS;
use soroban_sdk::{contractclient, contracttype, Address, Env, String, Vec};

use crate::errors::ReputationError;
use crate::types::{DataKey, RatingRecord};
use crate::{events, storage};

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum ShipmentStatus {
    Created,
    Accepted,
    InTransit,
    Delivered,
    Completed,
    Disputed,
    Cancelled,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct Shipment {
    pub id: u64,
    pub shipper: Address,
    pub carrier: Option<Address>,
    pub origin: String,
    pub destination: String,
    pub cargo_description: String,
    pub weight_kg: u32,
    pub price: i128,
    pub status: ShipmentStatus,
    pub created_at: u64,
    pub updated_at: u64,
}

#[contractclient(name = "ShipmentClient")]
pub trait ShipmentInterface {
    fn get_shipment(env: Env, shipment_id: u64) -> Shipment;
}


/// Submit a 1-5 star rating for a completed shipment.
///
/// Rules:
/// - Score must be 1-5.
/// - Cannot rate yourself.
/// - Each address can only rate a given shipment once.
/// - `rater` must be a registered user.
/// - `rated` must be a registered user.
pub fn submit(
    env: &Env,
    rater: Address,
    shipment_id: u64,
    rated: Address,
    score: u32,
) -> Result<u64, ReputationError> {
    rater.require_auth();
    storage::require_not_paused(env)?;

    if !(1..=5).contains(&score) {
        return Err(ReputationError::InvalidScore);
    }
    if rater == rated {
        return Err(ReputationError::CannotRateSelf);
    }

    // The rater must be registered: creating addresses is free, so an
    // unchecked rater would be the cheapest input for rating-farming.
    storage::load_reputation(env, &rater)?;

    // Cross-contract check: shipment must exist, be Completed, and the pair
    // must be the actual shipper/carrier (issue #2034).
    let shipment_contract = storage::authorized_contract(env)?;
    let shipment = ShipmentClient::new(env, &shipment_contract).get_shipment(&shipment_id);
    if shipment.status != ShipmentStatus::Completed {
        return Err(ReputationError::InvalidShipmentState);
    }
    let carrier = shipment.carrier.clone().ok_or(ReputationError::Unauthorized)?;
    let valid_pair = (rater.clone() == shipment.shipper && rated.clone() == carrier)
        || (rater.clone() == carrier && rated.clone() == shipment.shipper);
    if !valid_pair {
        return Err(ReputationError::Unauthorized);
    }

    // Prevent duplicate ratings per shipment per rater.
    let mut raters: Vec<Address> = env
        .storage()
        .persistent()
        .get(&DataKey::ShipmentRaters(shipment_id))
        .unwrap_or_else(|| Vec::new(env));

    if raters.contains(&rater) {
        return Err(ReputationError::AlreadyRatedShipment);
    }

    // The rated user must be registered.
    let mut rep = storage::load_reputation(env, &rated)?;

    // Record the rating.
    let rating_id = storage::next_rating_id(env);
    let now = env.ledger().timestamp();

    let record = RatingRecord {
        id: rating_id,
        shipment_id,
        rater: rater.clone(),
        rated,
        score,
        timestamp: now,
    };

    env.storage()
        .persistent()
        .set(&DataKey::Rating(rating_id), &record);
    env.storage()
        .persistent()
        .extend_ttl(&DataKey::Rating(rating_id), TTL_LEDGERS, TTL_LEDGERS);

    // Index the rating by its recipient so the user's reviews are listable.
    storage::append_rating_for(env, &record.rated, rating_id);

    // Mark rater for this shipment.
    raters.push_back(rater);
    env.storage()
        .persistent()
        .set(&DataKey::ShipmentRaters(shipment_id), &raters);
    env.storage().persistent().extend_ttl(
        &DataKey::ShipmentRaters(shipment_id),
        TTL_LEDGERS,
        TTL_LEDGERS,
    );

    // Update the rated user's reputation.
    rep.total_rating_points += (score as u64) * 100;
    rep.rating_count += 1;
    rep.average_rating = (rep.total_rating_points / rep.rating_count) as u32;
    rep.last_updated = now;
    storage::save_reputation(env, &rep);

    events::submitted(env, &record);
    events::updated(env, &rep);
    Ok(rating_id)
}

/// Admin voids a rating, reversing its effect on the rated user's aggregate
/// and freeing the rater to submit a new rating for the same shipment.
pub fn void(env: &Env, rating_id: u64) -> Result<(), ReputationError> {
    storage::admin(env)?.require_auth();

    let record: RatingRecord = env
        .storage()
        .persistent()
        .get(&DataKey::Rating(rating_id))
        .ok_or(ReputationError::RatingNotFound)?;

    env.storage()
        .persistent()
        .remove(&DataKey::Rating(rating_id));

    // A voided rating must disappear from the recipient's list as well.
    storage::remove_rating_for(env, &record.rated, rating_id);

    // Free the rater to submit a new rating for this shipment.
    let raters: Vec<Address> = env
        .storage()
        .persistent()
        .get(&DataKey::ShipmentRaters(record.shipment_id))
        .unwrap_or_else(|| Vec::new(env));
    let mut remaining = Vec::new(env);
    for rater in raters.into_iter() {
        if rater != record.rater {
            remaining.push_back(rater);
        }
    }
    // Match `storage::remove_from_list` in the shipment crate: drop the key
    // entirely once the list is empty, and bump the TTL while it still holds
    // entries. Writing back an empty vector would leave a dead persistent
    // entry that never gets extended and expires independently of the data.
    let raters_key = DataKey::ShipmentRaters(record.shipment_id);
    if remaining.is_empty() {
        env.storage().persistent().remove(&raters_key);
    } else {
        env.storage().persistent().set(&raters_key, &remaining);
        env.storage()
            .persistent()
            .extend_ttl(&raters_key, TTL_LEDGERS, TTL_LEDGERS);
    }

    // Reverse the rating's effect on the rated user's aggregate.
    let mut rep = storage::load_reputation(env, &record.rated)?;
    rep.total_rating_points = rep.total_rating_points.saturating_sub(record.score * 100);
    rep.rating_count = rep.rating_count.saturating_sub(1);
    rep.average_rating = if rep.rating_count == 0 {
        0
    } else {
        rep.total_rating_points / rep.rating_count
    };
    rep.last_updated = env.ledger().timestamp();
    storage::save_reputation(env, &rep);

    events::updated(env, &rep);
    Ok(())
}
