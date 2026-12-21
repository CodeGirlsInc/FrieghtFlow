use soroban_sdk::testutils::Address as _;
use soroban_sdk::Address;

use super::setup;
use crate::errors::DocumentError;
use crate::types::{DocumentType, HashAlgorithm};

#[test]
fn test_admin_rotation_and_pause_block_uploads() {
    let ctx = setup();
    let new_admin = Address::generate(&ctx.env);

    ctx.client.propose_admin(&ctx.admin, &new_admin);
    ctx.client.accept_admin(&new_admin);
    ctx.client.pause(&new_admin);

    let result = ctx.client.try_register_document(
        &ctx.shipper,
        &ctx.shipment_id,
        &DocumentType::Invoice,
        &ctx.fake_hash(),
        &HashAlgorithm::Sha256,
        &ctx.fake_cid(),
    );
    assert_eq!(result, Err(Ok(DocumentError::Paused)));

    ctx.client.unpause(&new_admin);
    let id = ctx.client.register_document(
        &ctx.shipper,
        &ctx.shipment_id,
        &DocumentType::Invoice,
        &ctx.fake_hash(),
        &HashAlgorithm::Sha256,
        &ctx.fake_cid(),
    );
    assert_eq!(id, 1);
}

/// Issue #2023: two-step admin handover.

/// The impostor is not the current admin, so proposing a new admin fails.
#[test]
fn test_propose_admin_requires_current_admin() {
    let ctx = setup();
    let impostor = Address::generate(&ctx.env);
    let new_admin = Address::generate(&ctx.env);

    let result = ctx.client.try_propose_admin(&impostor, &new_admin);
    assert_eq!(result, Err(Ok(DocumentError::Unauthorized)));
}

/// Only the proposed new admin can accept the handover.
#[test]
fn test_accept_admin_requires_proposed_admin() {
    let ctx = setup();
    let new_admin = Address::generate(&ctx.env);
    let impostor = Address::generate(&ctx.env);

    ctx.client.propose_admin(&ctx.admin, &new_admin);

    let result = ctx.client.try_accept_admin(&impostor);
    assert_eq!(result, Err(Ok(DocumentError::Unauthorized)));

    ctx.client.accept_admin(&new_admin);
}

#[test]
fn test_cancel_admin_removes_pending_proposal() {
    let ctx = setup();
    let new_admin = Address::generate(&ctx.env);

    ctx.client.propose_admin(&ctx.admin, &new_admin);
    ctx.client.cancel_admin(&ctx.admin);

    ctx.client.propose_admin(&ctx.admin, &new_admin);
    ctx.client.accept_admin(&new_admin);
}

// --- Issue #1450: set_shipment_contract must check require_not_paused ---

/// set_shipment_contract is now blocked while the contract is paused,
/// matching the behaviour of EscrowContract::set_shipment_contract.
#[test]
fn test_set_shipment_contract_blocked_when_paused() {
    let ctx = setup();
    ctx.client.pause(&ctx.admin);

    let new_shipment = Address::generate(&ctx.env);
    let result = ctx.client.try_set_shipment_contract(&new_shipment);
    assert_eq!(result, Err(Ok(DocumentError::Paused)));
}

/// set_shipment_contract succeeds when the contract is unpaused.
#[test]
fn test_set_shipment_contract_succeeds_when_unpaused() {
    let ctx = setup();
    let new_shipment = Address::generate(&ctx.env);

    // Must not panic — contract is unpaused at this point.
    ctx.client.set_shipment_contract(&new_shipment);
}

#[test]
fn test_initialize_without_admin_auth_fails() {
    let env = soroban_sdk::Env::default();
    let admin = Address::generate(&env);
    let id = env.register(crate::DocumentContract {}, ());
    let client = crate::DocumentContractClient::new(&env, &id);

    assert!(client.try_initialize(&admin, &Address::generate(&env)).is_err());
}
