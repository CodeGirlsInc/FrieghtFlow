//! The contract's ABI surface.
//!
//! Every entrypoint is declared here in one `#[contractimpl]` block so the
//! externally callable interface can be read in one place; the logic behind
//! each one lives in [`crate::registry`] or [`crate::verification`].

use soroban_sdk::{contract, contractimpl, Address, Bytes, BytesN, Env, String, Vec};

use crate::errors::DocumentError;
use crate::types::{DataKey, DocumentRecord, DocumentType, HashAlgorithm};
use crate::{events, registry, storage, verification};

#[contract]
pub struct DocumentContract;

#[contractimpl]
impl DocumentContract {
    /// One-time setup.
    ///
    /// `shipment_contract` is the shipment contract every `register_document`
    /// call validates its `shipment_id` against.
    pub fn initialize(
        env: Env,
        admin: Address,
        shipment_contract: Address,
    ) -> Result<(), DocumentError> {
        admin.require_auth();
        if common::admin(&env).is_some() {
            return Err(DocumentError::AlreadyInitialized);
        }
        env.storage().instance().set(&common::ADMIN_KEY, &admin);
        common::set_paused(&env, false);
        env.storage()
            .instance()
            .set(&DataKey::ShipmentContract, &shipment_contract);
        env.storage().persistent().set(&DataKey::Counter, &0u64);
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
    ) -> Result<(), DocumentError> {
        common::extend_instance_ttl(&env);
        let admin = common::require_admin(&env, DocumentError::NotInitialized)?;
        admin.require_auth();
        if admin != current_admin {
            return Err(DocumentError::Unauthorized);
        }
        if new_admin == current_admin {
            return Err(DocumentError::Unauthorized);
        }
        env.storage().instance().set(&DataKey::PendingAdmin, &new_admin);
        events::admin_proposed(&env, &new_admin);
        Ok(())
    }

    /// Accept a pending admin transfer. Callable only by the proposed new admin.
    pub fn accept_admin(env: Env, new_admin: Address) -> Result<(), DocumentError> {
        common::extend_instance_ttl(&env);
        new_admin.require_auth();
        let pending = env
            .storage()
            .instance()
            .get::<_, Address>(&DataKey::PendingAdmin)
            .ok_or(DocumentError::NotFound)?;
        if pending != new_admin {
            return Err(DocumentError::Unauthorized);
        }
        env.storage().instance().set(&common::ADMIN_KEY, &new_admin);
        env.storage().instance().remove(&DataKey::PendingAdmin);
        events::admin_changed(&env, &new_admin);
        Ok(())
    }

    /// Cancel a pending admin transfer. Callable only by the current admin.
    pub fn cancel_admin(env: Env, current_admin: Address) -> Result<(), DocumentError> {
        common::extend_instance_ttl(&env);
        let admin = common::require_admin(&env, DocumentError::NotInitialized)?;
        admin.require_auth();
        if admin != current_admin {
            return Err(DocumentError::Unauthorized);
        }
        if !env.storage().instance().has(&DataKey::PendingAdmin) {
            return Err(DocumentError::NotFound);
        }
        env.storage().instance().remove(&DataKey::PendingAdmin);
        Ok(())
    }

    /// Admin-only: pause all state-mutating entrypoints.
    pub fn pause(env: Env, admin: Address) -> Result<(), DocumentError> {
        common::extend_instance_ttl(&env);
        let current = common::require_admin(&env, DocumentError::NotInitialized)?;
        current.require_auth();
        if current != admin {
            return Err(DocumentError::Unauthorized);
        }
        common::set_paused(&env, true);
        events::paused(&env, &current);
        Ok(())
    }

    /// Admin-only: resume state-mutating entrypoints.
    pub fn unpause(env: Env, admin: Address) -> Result<(), DocumentError> {
        common::extend_instance_ttl(&env);
        let current = common::require_admin(&env, DocumentError::NotInitialized)?;
        current.require_auth();
        if current != admin {
            return Err(DocumentError::Unauthorized);
        }
        common::set_paused(&env, false);
        events::unpaused(&env, &current);
        Ok(())
    }

    /// Admin-only: repoint this registry at a different shipment contract
    /// (e.g. after the shipment contract is redeployed).
    ///
    /// Consistent with `EscrowContract::set_shipment_contract`, this now
    /// additionally guards against mutation while the contract is paused.
    pub fn set_shipment_contract(
        env: Env,
        shipment_contract: Address,
    ) -> Result<(), DocumentError> {
        common::extend_instance_ttl(&env);
        common::require_admin(&env, DocumentError::NotInitialized)?.require_auth();
        common::require_not_paused(&env, DocumentError::Paused)?;
        env.storage()
            .instance()
            .set(&DataKey::ShipmentContract, &shipment_contract);
        Ok(())
    }

    /// Anchor a document to a shipment. See [`registry::register`].
    ///
    /// `ipfs_cid` must be between `registry::MIN_IPFS_CID_LEN` (8) and
    /// `registry::MAX_IPFS_CID_LEN` (512) bytes, so an empty value can
    /// never be stored as an off-chain pointer.
    pub fn register_document(
        env: Env,
        uploader: Address,
        shipment_id: u64,
        doc_type: DocumentType,
        content_hash: BytesN<32>,
        hash_algorithm: HashAlgorithm,
        ipfs_cid: Bytes,
    ) -> Result<u64, DocumentError> {
        common::extend_instance_ttl(&env);
        registry::register(
            &env,
            uploader,
            shipment_id,
            doc_type,
            content_hash,
            hash_algorithm,
            ipfs_cid,
        )
    }

    /// Admin marks a document authentic. See [`verification::verify`].
    pub fn verify_document(env: Env, verifier: Address, doc_id: u64) -> Result<(), DocumentError> {
        common::extend_instance_ttl(&env);
        verification::verify(&env, verifier, doc_id)
    }

    /// Admin flags a previously-verified document as fraudulent, reversing
    /// its verification. See [`verification::flag`].
    pub fn flag_document(
        env: Env,
        admin: Address,
        doc_id: u64,
        reason: String,
    ) -> Result<(), DocumentError> {
        common::extend_instance_ttl(&env);
        verification::flag(&env, admin, doc_id, reason)
    }

    /// Uploader marks one of their own unverified documents as superseded by
    /// a newer document on the same shipment. See [`registry::supersede`].
    pub fn supersede_document(
        env: Env,
        uploader: Address,
        doc_id: u64,
        new_doc_id: u64,
    ) -> Result<(), DocumentError> {
        common::extend_instance_ttl(&env);
        registry::supersede(&env, uploader, doc_id, new_doc_id)
    }

    /// The id of the document that supersedes `doc_id`, if any.
    pub fn get_superseded_by(env: Env, doc_id: u64) -> Option<u64> {
        env.storage()
            .persistent()
            .get(&DataKey::SupersededBy(doc_id))
    }

    /// Check a hash against the registered one. See [`verification::check_integrity`].
    pub fn check_integrity(
        env: Env,
        doc_id: u64,
        hash_to_check: BytesN<32>,
    ) -> Result<bool, DocumentError> {
        verification::check_integrity(&env, doc_id, hash_to_check)
    }

    pub fn get_document(env: Env, doc_id: u64) -> Result<DocumentRecord, DocumentError> {
        storage::load(&env, doc_id)
    }

    pub fn get_documents_by_shipment(
        env: Env,
        shipment_id: u64,
        offset: u32,
        limit: u32,
    ) -> Vec<u64> {
        let limit = limit.min(common::MAX_PAGE_SIZE);
        let mut out = Vec::new(&env);
        let count: u32 = env
            .storage()
            .persistent()
            .get(&DataKey::ShipmentDocCount(shipment_id))
            .unwrap_or(0u32);
        if offset >= count {
            return out;
        }
        let end = offset.saturating_add(limit).min(count);
        let mut i = offset;
        while i < end {
            if let Some(id) = env
                .storage()
                .persistent()
                .get::<_, u64>(&DataKey::ShipmentDocItem(shipment_id, i))
            {
                out.push_back(id);
            }
            i += 1;
        }
        out
    }

    pub fn get_total_documents(env: Env) -> u64 {
        env.storage()
            .persistent()
            .get(&DataKey::Counter)
            .unwrap_or(0)
    }

    /// The shipment contract this registry validates against.
    pub fn get_shipment_contract(env: Env) -> Result<Address, DocumentError> {
        storage::shipment_contract(&env)
    }

    /// Admin-only: replace this contract's Wasm, keeping its address and storage.
    /// Allowed while paused so a fix can ship during an incident.
    pub fn upgrade(env: Env, new_wasm_hash: BytesN<32>) -> Result<(), DocumentError> {
        common::require_admin(&env, DocumentError::NotInitialized)?.require_auth();
        common::extend_instance_ttl(&env);
        common::upgrade(&env, soroban_sdk::symbol_short!("document"), new_wasm_hash);
        Ok(())
    }

    /// Admin-only: migration hook to call once after `upgrade`.
    pub fn migrate(env: Env) -> Result<bool, DocumentError> {
        common::require_admin(&env, DocumentError::NotInitialized)?.require_auth();
        common::extend_instance_ttl(&env);
        Ok(common::migrate(&env))
    }

    /// The storage version last recorded by `migrate`.
    pub fn get_version(env: Env) -> u32 {
        common::version(&env)
    }
}
