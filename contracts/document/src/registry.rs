//! Registering a document against a shipment.

use common::{TTL_EXTEND_TO, TTL_THRESHOLD};
use soroban_sdk::{Address, Bytes, BytesN, Env, Vec};

use crate::errors::DocumentError;
use crate::shipment::{Shipment, ShipmentClient, ShipmentStatus};
use crate::types::{DataKey, DocumentRecord, DocumentType, HashAlgorithm};
use crate::{events, storage};

/// Maximum byte length for `ipfs_cid` in `register_document`.
///
/// A CIDv0/CIDv1 string is typically ≤100 chars when Base58/Base32-encoded;
/// 512 bytes is a generous ceiling that still prevents unbounded storage
/// growth, matching the upper-bound discipline in `shipper::create`.
pub const MAX_IPFS_CID_LEN: u32 = 512;

/// Minimum byte length for `ipfs_cid` in `register_document`.
///
/// An empty (or near-empty) CID would store an off-chain pointer that
/// does not exist, making the record claim provenance it cannot back.
/// 8 bytes is the length of `bafkqaaa`, the shortest canonical CIDv1
/// encoding, so no legitimate CID is rejected.
pub const MIN_IPFS_CID_LEN: u32 = 8;

/// Register a new document for a shipment.
///
/// `content_hash`    — 32-byte hash of the document file, computed with
///                      `hash_algorithm`.
/// `hash_algorithm`  — which algorithm `content_hash` was computed with.
/// `ipfs_cid`        — IPFS CID (as bytes) pointing to the full document.
///                     Must be at least `MIN_IPFS_CID_LEN` (8) bytes and
///                     must not exceed `MAX_IPFS_CID_LEN` (512) bytes.
///
/// The shipment must exist in the configured shipment contract, and
/// `uploader` must be a party to it (its shipper or its carrier). Without both
/// checks a document could be anchored to a nonexistent or unrelated shipment,
/// which is exactly the claim this registry exists to make trustworthy.
pub fn register(
    env: &Env,
    uploader: Address,
    shipment_id: u64,
    doc_type: DocumentType,
    content_hash: BytesN<32>,
    hash_algorithm: HashAlgorithm,
    ipfs_cid: Bytes,
) -> Result<u64, DocumentError> {
    uploader.require_auth();
    storage::require_not_paused(env)?;

    if ipfs_cid.len() > MAX_IPFS_CID_LEN {
        return Err(DocumentError::FieldTooLong);
    }
    if ipfs_cid.len() < MIN_IPFS_CID_LEN {
        return Err(DocumentError::FieldTooShort);
    }

    let shipment = fetch_shipment(env, shipment_id)?;
    if !shipment.is_party(&uploader) {
        return Err(DocumentError::NotShipmentParty);
    }
    // #1859: a cancelled job must not accumulate new paperwork. Other
    // statuses (including Completed, for post-delivery invoices/proofs and
    // Disputed, for evidence) remain valid upload surfaces; see README.
    if shipment.status == ShipmentStatus::Cancelled {
        return Err(DocumentError::ShipmentCancelled);
    }

    let id = storage::next_id(env);
    let doc = DocumentRecord {
        id,
        shipment_id,
        uploader,
        doc_type,
        content_hash,
        hash_algorithm,
        ipfs_cid,
        uploaded_at: env.ledger().timestamp(),
        is_verified: false,
        verified_by: None,
        verified_at: 0,
        flagged_by: None,
        flagged_at: 0,
        flag_reason: None,
    };

    storage::store(env, &doc);

    // Append to the shipment's document list.
    // Paged index (issue #2027): append as count+item to avoid rewriting the whole list.
    let count_key = DataKey::ShipmentDocCount(shipment_id);
    let count: u32 = env.storage().persistent().get(&count_key).unwrap_or(0u32);
    let item_key = DataKey::ShipmentDocItem(shipment_id, count);
    env.storage().persistent().set(&item_key, &id);
    env.storage()
        .persistent()
        .extend_ttl(&item_key, TTL_THRESHOLD, TTL_EXTEND_TO);
    let new_count = count + 1;
    env.storage().persistent().set(&count_key, &new_count);
    env.storage()
        .persistent()
        .extend_ttl(&count_key, TTL_THRESHOLD, TTL_EXTEND_TO);

    events::registered(env, &doc);
    Ok(id)
}

/// Mark one of the caller's own unverified documents as superseded by a newer
/// document on the same shipment.
///
/// A document record itself is immutable, so the replacement is recorded under
/// a separate [`DataKey::SupersededBy`] entry and surfaced through
/// `get_superseded_by`. Only the original uploader may supersede a document,
/// only while it is unverified, and the replacement must belong to the same
/// uploader and the same shipment.
pub fn supersede(
    env: &Env,
    uploader: Address,
    doc_id: u64,
    new_doc_id: u64,
) -> Result<(), DocumentError> {
    uploader.require_auth();
    storage::require_not_paused(env)?;

    let doc = storage::load(env, doc_id)?;
    if doc.uploader != uploader {
        return Err(DocumentError::Unauthorized);
    }
    if doc.is_verified {
        return Err(DocumentError::AlreadyVerified);
    }
    if doc_id == new_doc_id {
        return Err(DocumentError::InvalidSupersede);
    }

    let replacement = storage::load(env, new_doc_id)?;
    if replacement.uploader != uploader || replacement.shipment_id != doc.shipment_id {
        return Err(DocumentError::InvalidSupersede);
    }

    let key = DataKey::SupersededBy(doc_id);
    env.storage().persistent().set(&key, &new_doc_id);
    env.storage()
        .persistent()
        .extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);

    events::superseded(env, doc_id, new_doc_id);
    Ok(())
}

/// Cross-contract read of `shipment_id` from the configured shipment contract,
/// mapping "no such shipment" onto a typed error instead of letting the
/// callee's trap unwind this contract.
fn fetch_shipment(env: &Env, shipment_id: u64) -> Result<Shipment, DocumentError> {
    let client = ShipmentClient::new(env, &storage::shipment_contract(env)?);

    client
        .try_get_shipment(&shipment_id)
        // The shipment contract returned an error — the id is unknown.
        .map_err(|_| DocumentError::ShipmentNotFound)?
        // A decode failure means our mirrored `Shipment` has drifted from the
        // shipment contract's; that is a deployment bug, not user input, and
        // deserves its own error code (#1858).
        .map_err(|_| DocumentError::ShipmentDecodeFailed)
}
