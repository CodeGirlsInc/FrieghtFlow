//! The contract's ABI surface.
//!
//! Every entrypoint is declared here in one `#[contractimpl]` block so the
//! externally callable interface can be read in one place; the logic behind
//! each one lives in [`crate::users`], [`crate::rating`] or [`crate::stats`].

use soroban_sdk::{contract, contractimpl, Address, BytesN, Env, Vec};

use crate::errors::ReputationError;
use crate::outcome::Outcome;
use crate::types::{DataKey, RatingRecord, Reputation, UserType};
use common::paginate;
use crate::{authorized, rating, stats, storage, users};

#[contract]
pub struct ReputationContract;

#[contractimpl]
impl ReputationContract {
    /// One-time initialisation.
    /// `authorized_contract` is the shipment contract address that is allowed
    /// to call `update_stats` without extra auth.
    pub fn initialize(
        env: Env,
        admin: Address,
        authorized_contract: Address,
    ) -> Result<(), ReputationError> {
        admin.require_auth();
        if common::admin(&env).is_some() {
            return Err(ReputationError::AlreadyInitialized);
        }
        env.storage().instance().set(&common::ADMIN_KEY, &admin);
        common::set_paused(&env, false);
        env.storage()
            .instance()
            .set(&DataKey::AuthorizedContract, &authorized_contract);
        env.storage()
            .persistent()
            .set(&DataKey::RatingCounter, &0u64);
        common::extend_instance_ttl(&env);
        events::initialized(&env, &admin);
        Ok(())
    }

    /// Propose a new admin. Callable only by the current admin, starting a
    /// two-step handover completed by [`accept_admin`].
    pub fn propose_admin(
        env: Env,
        current_admin: Address,
        new_admin: Address,
    ) -> Result<(), ReputationError> {
        common::extend_instance_ttl(&env);
        let admin = common::require_admin(&env, ReputationError::NotInitialized)?;
        admin.require_auth();
        if admin != current_admin {
            return Err(ReputationError::Unauthorized);
        }
        if new_admin == current_admin {
            return Err(ReputationError::Unauthorized);
        }
        env.storage().instance().set(&DataKey::PendingAdmin, &new_admin);
        events::admin_proposed(&env, &new_admin);
        Ok(())
    }

    /// Accept a pending admin transfer. Callable only by the proposed new admin.
    pub fn accept_admin(env: Env, new_admin: Address) -> Result<(), ReputationError> {
        common::extend_instance_ttl(&env);
        new_admin.require_auth();
        let pending = env
            .storage()
            .instance()
            .get::<_, Address>(&DataKey::PendingAdmin)
            .ok_or(ReputationError::NoPendingAdmin)?;
        if pending != new_admin {
            return Err(ReputationError::Unauthorized);
        }
        env.storage().instance().set(&common::ADMIN_KEY, &new_admin);
        env.storage().instance().remove(&DataKey::PendingAdmin);
        events::admin_changed(&env, &new_admin);
        Ok(())
    }

    /// Cancel a pending admin transfer. Callable only by the current admin.
    pub fn cancel_admin(env: Env, current_admin: Address) -> Result<(), ReputationError> {
        common::extend_instance_ttl(&env);
        let admin = common::require_admin(&env, ReputationError::NotInitialized)?;
        admin.require_auth();
        if admin != current_admin {
            return Err(ReputationError::Unauthorized);
        }
        if !env.storage().instance().has(&DataKey::PendingAdmin) {
            return Err(ReputationError::NoPendingAdmin);
        }
        env.storage().instance().remove(&DataKey::PendingAdmin);
        Ok(())
    }

    /// Admin-only: repoint `update_stats` at a new authorized contract.
    ///
    /// Needed because `initialize` sets the address once; without this the
    /// link breaks permanently if the shipment contract is redeployed.
    pub fn set_authorized_contract(
        env: Env,
        admin: Address,
        new_contract: Address,
    ) -> Result<(), ReputationError> {
        common::extend_instance_ttl(&env);
        authorized::set(&env, admin, new_contract)
    }

    /// The contract address currently allowed to call `update_stats`.
    pub fn get_authorized_contract(env: Env) -> Result<Address, ReputationError> {
        storage::authorized_contract(&env)
    }

    /// Admin-only: pause all state-mutating entrypoints.
    pub fn pause(env: Env, admin: Address) -> Result<(), ReputationError> {
        common::extend_instance_ttl(&env);
        let current = common::require_admin(&env, ReputationError::NotInitialized)?;
        current.require_auth();
        if current != admin {
            return Err(ReputationError::Unauthorized);
        }
        common::set_paused(&env, true);
        events::paused(&env, &current);
        Ok(())
    }

    /// Admin-only: resume state-mutating entrypoints.
    pub fn unpause(env: Env, admin: Address) -> Result<(), ReputationError> {
        common::extend_instance_ttl(&env);
        let current = common::require_admin(&env, ReputationError::NotInitialized)?;
        current.require_auth();
        if current != admin {
            return Err(ReputationError::Unauthorized);
        }
        common::set_paused(&env, false);
        events::unpaused(&env, &current);
        Ok(())
    }

    /// Register a user. See [`users::register`].
    pub fn register_user(
        env: Env,
        user: Address,
        user_type: UserType,
    ) -> Result<(), ReputationError> {
        common::extend_instance_ttl(&env);
        users::register(&env, user, user_type)
    }

    /// Correct a mis-registered `UserType` in one user-signed call — the
    /// reputation analogue of identity's `update_identity`. See
    /// [`users::update`].
    pub fn update_user_type(
        env: Env,
        user: Address,
        user_type: UserType,
    ) -> Result<(), ReputationError> {
        common::extend_instance_ttl(&env);
        users::update(&env, user, user_type)
    }

    /// Submit a 1-5 star rating. See [`rating::submit`].
    ///
    /// Both `rater` and `rated` must be registered users; an unregistered
    /// caller receives [`ReputationError::UserNotFound`].
    pub fn submit_rating(
        env: Env,
        rater: Address,
        shipment_id: u64,
        rated: Address,
        score: u32,
    ) -> Result<u64, ReputationError> {
        common::extend_instance_ttl(&env);
        rating::submit(&env, rater, shipment_id, rated, score)
    }

    /// Admin voids a rating. See [`rating::void`].
    pub fn void_rating(env: Env, rating_id: u64) -> Result<(), ReputationError> {
        common::extend_instance_ttl(&env);
        rating::void(&env, rating_id)
    }

    /// Record a completed shipment. See [`stats::update`].
    ///
    /// The `was_on_time`/`was_successful` boolean pair is replaced by the
    /// typed [`Outcome`] value, which names exactly one result and enforces
    /// that it is appropriate for the user'\''s type. Callers that pass a
    /// carrier-only outcome for a shipper (or vice versa) receive
    /// [`ReputationError::UserTypeMismatch`] instead of silent discard.
    pub fn update_stats(
        env: Env,
        caller: Address,
        user: Address,
        shipment_id: u64,
        outcome: Outcome,
    ) -> Result<(), ReputationError> {
        common::extend_instance_ttl(&env);
        stats::update(&env, caller, user, shipment_id, outcome)
    }

    /// Composite 0-1000 reputation score. See [`stats::score`].
    pub fn calculate_score(env: Env, user: Address) -> Result<u32, ReputationError> {
        stats::score(&env, user)
    }

    pub fn get_reputation(env: Env, user: Address) -> Result<Reputation, ReputationError> {
        storage::load_reputation(&env, &user)
    }

    pub fn get_rating(env: Env, rating_id: u64) -> Result<RatingRecord, ReputationError> {
        env.storage()
            .persistent()
            .get(&DataKey::Rating(rating_id))
            .ok_or(ReputationError::RatingNotFound)
    }

    pub fn has_rated_shipment(env: Env, shipment_id: u64, rater: Address) -> bool {
        env.storage()
            .persistent()
            .get::<DataKey, Vec<Address>>(&DataKey::ShipmentRaters(shipment_id))
            .map(|raters| raters.contains(&rater))
            .unwrap_or(false)
    }

    /// Paginated ids of the ratings `user` has received, newest last.
    /// Voided ratings are removed from the list.
    pub fn get_ratings_for(env: Env, user: Address, offset: u32, limit: u32) -> Vec<u64> {
        let list: Vec<u64> = env
            .storage()
            .persistent()
            .get(&DataKey::RatingsFor(user))
            .unwrap_or_else(|| Vec::new(&env));
        paginate(&env, list, offset, limit)
    }

    pub fn get_total_ratings(env: Env) -> u64 {
        env.storage()
            .persistent()
            .get(&DataKey::RatingCounter)
            .unwrap_or(0)
    }

    /// Admin-only: replace this contract's Wasm, keeping its address and storage.
    /// Allowed while paused so a fix can ship during an incident.
    pub fn upgrade(env: Env, new_wasm_hash: BytesN<32>) -> Result<(), ReputationError> {
        common::require_admin(&env, ReputationError::NotInitialized)?.require_auth();
        common::extend_instance_ttl(&env);
        common::upgrade(&env, soroban_sdk::Symbol::new(&env, "reputation"), new_wasm_hash);
        Ok(())
    }

    /// Admin-only: migration hook to call once after `upgrade`.
    pub fn migrate(env: Env) -> Result<bool, ReputationError> {
        common::require_admin(&env, ReputationError::NotInitialized)?.require_auth();
        common::extend_instance_ttl(&env);
        Ok(common::migrate(&env))
    }

    /// The storage version last recorded by `migrate`.
    pub fn get_version(env: Env) -> u32 {
        common::version(&env)
    }
}
