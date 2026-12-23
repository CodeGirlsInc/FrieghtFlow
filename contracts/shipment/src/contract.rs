//! The contract's ABI surface.
//!
//! Every entrypoint is declared here in one `#[contractimpl]` block so the
//! externally callable interface can be read in one place; the logic behind
//! each one lives in the module named in its body ([`crate::shipper`],
//! [`crate::carrier`], [`crate::dispute`]).

use soroban_sdk::{contract, contractimpl, Address, BytesN, Env, String, Vec};

use crate::errors::ShipmentError;
use crate::types::{DataKey, Dispute, Milestones, Shipment};
use crate::{carrier, dispute, events, shipper, storage};

#[contract]
pub struct ShipmentContract;

#[contractimpl]
impl ShipmentContract {
    /// One-time setup.
    pub fn initialize(env: Env, admin: Address) -> Result<(), ShipmentError> {
        admin.require_auth();
        if common::admin(&env).is_some() {
            return Err(ShipmentError::AlreadyInitialized);
        }
        env.storage().instance().set(&common::ADMIN_KEY, &admin);
        common::set_paused(&env, false);
        env.storage().persistent().set(&DataKey::Counter, &0u64);
        common::extend_instance_ttl(&env);
        events::initialized(&env, &admin);
        Ok(())
    }

    /// Propose a new admin. Callable only by the current admin, which starts a
    /// two-step handover: the proposal is stored under `PendingAdmin` and only
    /// takes effect once the new admin calls [`accept_admin`].
    pub fn propose_admin(
        env: Env,
        current_admin: Address,
        new_admin: Address,
    ) -> Result<(), ShipmentError> {
        common::extend_instance_ttl(&env);
        let admin = common::require_admin(&env, ShipmentError::NotInitialized)?;
        admin.require_auth();
        if admin != current_admin {
            return Err(ShipmentError::Unauthorized);
        }
        if new_admin == current_admin {
            return Err(ShipmentError::SelfDealing);
        }
        env.storage().instance().set(&DataKey::PendingAdmin, &new_admin);
        events::admin_proposed(&env, &new_admin);
        Ok(())
    }

    /// Accept a pending admin transfer. Callable only by the proposed new
    /// admin, which completes the two-step handover started by
    /// [`propose_admin`].
    pub fn accept_admin(env: Env, new_admin: Address) -> Result<(), ShipmentError> {
        common::extend_instance_ttl(&env);
        new_admin.require_auth();
        let pending = env
            .storage()
            .instance()
            .get::<_, Address>(&DataKey::PendingAdmin)
            .ok_or(ShipmentError::NotFound)?;
        if pending != new_admin {
            return Err(ShipmentError::Unauthorized);
        }
        env.storage().instance().set(&common::ADMIN_KEY, &new_admin);
        env.storage().instance().remove(&DataKey::PendingAdmin);
        events::admin_changed(&env, &new_admin);
        Ok(())
    }

    /// Cancel a pending admin transfer. Callable only by the current admin.
    pub fn cancel_admin(env: Env, current_admin: Address) -> Result<(), ShipmentError> {
        common::extend_instance_ttl(&env);
        let admin = common::require_admin(&env, ShipmentError::NotInitialized)?;
        admin.require_auth();
        if admin != current_admin {
            return Err(ShipmentError::Unauthorized);
        }
        if !env.storage().instance().has(&DataKey::PendingAdmin) {
            return Err(ShipmentError::NotFound);
        }
        env.storage().instance().remove(&DataKey::PendingAdmin);
        Ok(())
    }

    /// Admin-only: set the identity contract used to verify carriers on
    /// [`accept_shipment`] (issue #2029). Pass `None` to disable the check.
    pub fn set_identity_contract(
        env: Env,
        admin: Address,
        identity_contract: Option<Address>,
    ) -> Result<(), ShipmentError> {
        common::extend_instance_ttl(&env);
        admin.require_auth();
        if admin != storage::admin(&env)? {
            return Err(ShipmentError::Unauthorized);
        }
        match identity_contract {
            Some(addr) => env
                .storage()
                .instance()
                .set(&DataKey::IdentityContract, &addr),
            None => env.storage().instance().remove(&DataKey::IdentityContract),
        }
        Ok(())
    }

    /// Returns the configured identity contract, if any.
    pub fn get_identity_contract(env: Env) -> Option<Address> {
        env.storage().instance().get(&DataKey::IdentityContract)
    }

    /// Admin-only: configure escrow contract for funded-pickup checks (#2031).
    pub fn set_escrow_contract(
        env: Env,
        admin: Address,
        escrow_contract: Option<Address>,
    ) -> Result<(), ShipmentError> {
        common::extend_instance_ttl(&env);
        admin.require_auth();
        if admin != storage::admin(&env)? {
            return Err(ShipmentError::Unauthorized);
        }
        match escrow_contract {
            Some(addr) => env
                .storage()
                .instance()
                .set(&DataKey::EscrowContract, &addr),
            None => env.storage().instance().remove(&DataKey::EscrowContract),
        }
        Ok(())
    }

    pub fn get_escrow_contract(env: Env) -> Option<Address> {
        env.storage().instance().get(&DataKey::EscrowContract)
    }

    /// Admin-only: configure reputation contract for completion reporting (#2030).
    pub fn set_reputation_contract(
        env: Env,
        admin: Address,
        reputation_contract: Option<Address>,
    ) -> Result<(), ShipmentError> {
        common::extend_instance_ttl(&env);
        admin.require_auth();
        if admin != storage::admin(&env)? {
            return Err(ShipmentError::Unauthorized);
        }
        match reputation_contract {
            Some(addr) => env
                .storage()
                .instance()
                .set(&DataKey::ReputationContract, &addr),
            None => env.storage().instance().remove(&DataKey::ReputationContract),
        }
        Ok(())
    }

    pub fn get_reputation_contract(env: Env) -> Option<Address> {
        env.storage().instance().get(&DataKey::ReputationContract)
    }

    /// Admin-only: pause all state-mutating entrypoints.
    pub fn pause(env: Env, admin: Address) -> Result<(), ShipmentError> {
        common::extend_instance_ttl(&env);
        let current = common::require_admin(&env, ShipmentError::NotInitialized)?;
        current.require_auth();
        if current != admin {
            return Err(ShipmentError::Unauthorized);
        }
        common::set_paused(&env, true);
        events::paused(&env, &current);
        Ok(())
    }

    /// Admin-only: resume state-mutating entrypoints.
    pub fn unpause(env: Env, admin: Address) -> Result<(), ShipmentError> {
        common::extend_instance_ttl(&env);
        let current = common::require_admin(&env, ShipmentError::NotInitialized)?;
        current.require_auth();
        if current != admin {
            return Err(ShipmentError::Unauthorized);
        }
        common::set_paused(&env, false);
        events::unpaused(&env, &current);
        Ok(())
    }

    /// Shipper posts a new shipment. See [`shipper::create`].
    pub fn create_shipment(
        env: Env,
        shipper: Address,
        origin: String,
        destination: String,
        cargo_description: String,
        weight_kg: u32,
        price: i128,
        expires_at: Option<u64>,
    ) -> Result<u64, ShipmentError> {
        common::extend_instance_ttl(&env);
        shipper::create(
            &env,
            shipper,
            origin,
            destination,
            cargo_description,
            weight_kg,
            price,
            expires_at,
        )
    }

    /// Shipper edits shipment terms while still `Created`. See [`shipper::update`].
    pub fn update_shipment(
        env: Env,
        shipper: Address,
        shipment_id: u64,
        destination: String,
        cargo_description: String,
        weight_kg: u32,
        price: i128,
    ) -> Result<(), ShipmentError> {
        common::extend_instance_ttl(&env);
        shipper::update(
            &env,
            shipper,
            shipment_id,
            destination,
            cargo_description,
            weight_kg,
            price,
        )
    }

    /// Shipper confirms delivery. See [`shipper::confirm_delivery`].
    pub fn confirm_delivery(
        env: Env,
        shipper: Address,
        shipment_id: u64,
    ) -> Result<(), ShipmentError> {
        common::extend_instance_ttl(&env);
        shipper::confirm_delivery(&env, shipper, shipment_id)
    }

    /// Shipper cancels the shipment. See [`shipper::cancel`].
    pub fn cancel_shipment(
        env: Env,
        shipper: Address,
        shipment_id: u64,
    ) -> Result<(), ShipmentError> {
        common::extend_instance_ttl(&env);
        shipper::cancel(&env, shipper, shipment_id)
    }

    /// Expire a shipment after its `expires_at` has passed (issue #2032).
    pub fn expire_shipment(env: Env, shipment_id: u64) -> Result<(), ShipmentError> {
        common::extend_instance_ttl(&env);
        shipper::expire(&env, shipment_id)
    }

    /// Carrier accepts an open shipment. See [`carrier::accept`].
    pub fn accept_shipment(
        env: Env,
        carrier: Address,
        shipment_id: u64,
    ) -> Result<(), ShipmentError> {
        common::extend_instance_ttl(&env);
        carrier::accept(&env, carrier, shipment_id)
    }

    /// Carrier gives back an accepted job before pickup. See
    /// [`carrier::withdraw_acceptance`] (#1864).
    pub fn withdraw_acceptance(
        env: Env,
        carrier: Address,
        shipment_id: u64,
    ) -> Result<(), ShipmentError> {
        common::extend_instance_ttl(&env);
        carrier::withdraw_acceptance(&env, carrier, shipment_id)
    }

    /// Carrier reports pickup. See [`carrier::mark_in_transit`].
    pub fn mark_in_transit(
        env: Env,
        carrier: Address,
        shipment_id: u64,
    ) -> Result<(), ShipmentError> {
        common::extend_instance_ttl(&env);
        carrier::mark_in_transit(&env, carrier, shipment_id)
    }

    /// Carrier reports delivery. See [`carrier::mark_delivered`].
    pub fn mark_delivered(
        env: Env,
        carrier: Address,
        shipment_id: u64,
    ) -> Result<(), ShipmentError> {
        common::extend_instance_ttl(&env);
        carrier::mark_delivered(&env, carrier, shipment_id)
    }

    /// Either party raises a dispute, optionally pointing at an off-chain
    /// reason by hash. See [`dispute::raise`] (#1863).
    pub fn raise_dispute(
        env: Env,
        caller: Address,
        shipment_id: u64,
        reason_hash: Option<BytesN<32>>,
    ) -> Result<(), ShipmentError> {
        common::extend_instance_ttl(&env);
        dispute::raise(&env, caller, shipment_id, reason_hash)
    }

    /// Admin resolves a dispute. See [`dispute::resolve`].
    pub fn resolve_dispute(
        env: Env,
        shipment_id: u64,
        resolve_as_completed: bool,
    ) -> Result<(), ShipmentError> {
        common::extend_instance_ttl(&env);
        dispute::resolve(&env, shipment_id, resolve_as_completed)
    }

    pub fn get_shipment(env: Env, shipment_id: u64) -> Result<Shipment, ShipmentError> {
        storage::load(&env, shipment_id)
    }

    /// Who raised the dispute, when, and the optional reason hash (#1863).
    pub fn get_dispute(env: Env, shipment_id: u64) -> Result<Dispute, ShipmentError> {
        storage::dispute(&env, shipment_id)
    }

    /// Accepted / in-transit / delivered / completed timestamps (#1865).
    /// Zero means that transition has not happened (or predates this getter).
    pub fn get_milestones(env: Env, shipment_id: u64) -> Milestones {
        storage::milestones(&env, shipment_id)
    }

    pub fn get_shipments_by_shipper(
        env: Env,
        shipper: Address,
        offset: u32,
        limit: u32,
    ) -> Vec<u64> {
        storage::page_shipper(&env, &shipper, offset, limit)
    }

    pub fn get_shipments_by_carrier(
        env: Env,
        carrier: Address,
        offset: u32,
        limit: u32,
    ) -> Vec<u64> {
        storage::page_carrier(&env, &carrier, offset, limit)
    }

    /// Paginated ids of shipments still in `Created`.
    ///
    /// Appended on create and removed on accept/cancel, so a carrier can list
    /// open work without scanning every shipment id.
    pub fn get_open_shipments(env: Env, offset: u32, limit: u32) -> Vec<u64> {
        storage::page_open(&env, offset, limit)
    }

    pub fn get_total_shipments(env: Env) -> u64 {
        env.storage()
            .persistent()
            .get(&DataKey::Counter)
            .unwrap_or(0)
    }

    /// Admin-only: replace this contract's Wasm, keeping its address and storage.
    /// Allowed while paused so a fix can ship during an incident.
    pub fn upgrade(env: Env, new_wasm_hash: BytesN<32>) -> Result<(), ShipmentError> {
        common::require_admin(&env, ShipmentError::NotInitialized)?.require_auth();
        common::extend_instance_ttl(&env);
        common::upgrade(&env, soroban_sdk::symbol_short!("shipment"), new_wasm_hash);
        Ok(())
    }

    /// Admin-only: migration hook to call once after `upgrade`.
    pub fn migrate(env: Env) -> Result<bool, ShipmentError> {
        common::require_admin(&env, ShipmentError::NotInitialized)?.require_auth();
        common::extend_instance_ttl(&env);
        Ok(common::migrate(&env))
    }

    /// The storage version last recorded by `migrate`.
    pub fn get_version(env: Env) -> u32 {
        common::version(&env)
    }
}
