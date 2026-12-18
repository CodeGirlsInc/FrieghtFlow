//! The contract's ABI surface.
//!
//! Every entrypoint is declared here in one `#[contractimpl]` block so the
//! externally callable interface can be read in one place; the logic behind
//! each one lives in the module named in its body ([`crate::shipper`],
//! [`crate::carrier`], [`crate::dispute`]).

use soroban_sdk::{contract, contractimpl, Address, BytesN, Env, String, Vec};

use crate::errors::ShipmentError;
use crate::types::{DataKey, Dispute, Milestones, Shipment};
use crate::{carrier, dispute, shipper, storage};

#[contract]
pub struct ShipmentContract;

#[contractimpl]
impl ShipmentContract {
    /// One-time setup.
    pub fn initialize(env: Env, admin: Address) -> Result<(), ShipmentError> {
        admin.require_auth();
        if env.storage().instance().has(&DataKey::Admin) {
            return Err(ShipmentError::AlreadyInitialized);
        }
        env.storage().instance().set(&DataKey::Admin, &admin);
        env.storage().instance().set(&DataKey::Paused, &false);
        env.storage().persistent().set(&DataKey::Counter, &0u64);
        common::extend_instance_ttl(&env);
        Ok(())
    }

    /// Transfer admin rights to a new address. Callable only by the current admin.
    pub fn rotate_admin(
        env: Env,
        current_admin: Address,
        new_admin: Address,
    ) -> Result<(), ShipmentError> {
        common::extend_instance_ttl(&env);
        current_admin.require_auth();
        if current_admin != storage::admin(&env)? {
            return Err(ShipmentError::Unauthorized);
        }
        env.storage().instance().set(&DataKey::Admin, &new_admin);
        Ok(())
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
            Some(addr) => env.storage().instance().set(&DataKey::EscrowContract, &addr),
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
            Some(addr) => env.storage().instance().set(&DataKey::ReputationContract, &addr),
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
        admin.require_auth();
        if admin != storage::admin(&env)? {
            return Err(ShipmentError::Unauthorized);
        }
        env.storage().instance().set(&DataKey::Paused, &true);
        Ok(())
    }

    /// Admin-only: resume state-mutating entrypoints.
    pub fn unpause(env: Env, admin: Address) -> Result<(), ShipmentError> {
        common::extend_instance_ttl(&env);
        admin.require_auth();
        if admin != storage::admin(&env)? {
            return Err(ShipmentError::Unauthorized);
        }
        env.storage().instance().set(&DataKey::Paused, &false);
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
        let list: Vec<u64> = env
            .storage()
            .persistent()
            .get(&DataKey::ShipperList(shipper))
            .unwrap_or_else(|| Vec::new(&env));
        storage::paginate(&env, list, offset, limit)
    }

    pub fn get_shipments_by_carrier(
        env: Env,
        carrier: Address,
        offset: u32,
        limit: u32,
    ) -> Vec<u64> {
        let list: Vec<u64> = env
            .storage()
            .persistent()
            .get(&DataKey::CarrierList(carrier))
            .unwrap_or_else(|| Vec::new(&env));
        storage::paginate(&env, list, offset, limit)
    }

    /// Paginated ids of shipments still in `Created`.
    ///
    /// Appended on create and removed on accept/cancel, so a carrier can list
    /// open work without scanning every shipment id.
    pub fn get_open_shipments(env: Env, offset: u32, limit: u32) -> Vec<u64> {
        let list: Vec<u64> = env
            .storage()
            .persistent()
            .get(&DataKey::OpenList)
            .unwrap_or_else(|| Vec::new(&env));
        storage::paginate(&env, list, offset, limit)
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
        env
            .storage()
            .instance()
            .get::<_, Address>(&DataKey::Admin)
            .ok_or(ShipmentError::NotInitialized)?.require_auth();
        common::extend_instance_ttl(&env);
        common::upgrade(&env, soroban_sdk::symbol_short!("shipment"), new_wasm_hash);
        Ok(())
    }

    /// Admin-only: migration hook to call once after `upgrade`.
    pub fn migrate(env: Env) -> Result<bool, ShipmentError> {
        env
            .storage()
            .instance()
            .get::<_, Address>(&DataKey::Admin)
            .ok_or(ShipmentError::NotInitialized)?.require_auth();
        common::extend_instance_ttl(&env);
        Ok(common::migrate(&env))
    }

    /// The storage version last recorded by `migrate`.
    pub fn get_version(env: Env) -> u32 {
        common::version(&env)
    }
}
