use soroban_sdk::{testutils::Address as _, Address};

use super::{make_shipment, setup, str};
use crate::errors::ShipmentError;

#[test]
fn test_pause_blocks_shipment_creation_and_admin_rotation_works() {
    let ctx = setup();
    let new_admin = Address::generate(&ctx.env);
    let shipper = Address::generate(&ctx.env);

    ctx.client.propose_admin(&ctx.admin, &new_admin);
    ctx.client.accept_admin(&new_admin);
    ctx.client.pause(&new_admin);

    let result = ctx.client.try_create_shipment(
        &shipper,
        &str(&ctx.env, "A"),
        &str(&ctx.env, "B"),
        &str(&ctx.env, "cargo"),
        &100u32,
        &1_000i128,
        &None,
    );
    assert_eq!(result, Err(Ok(ShipmentError::Paused)));

    ctx.client.unpause(&new_admin);
    make_shipment(&ctx, &shipper);
}

/// Issue #2023: two-step admin handover.

/// The impostor is not the current admin, so proposing a new admin fails.
#[test]
fn test_propose_admin_requires_current_admin() {
    let ctx = setup();
    let impostor = Address::generate(&ctx.env);
    let new_admin = Address::generate(&ctx.env);

    let result = ctx.client.try_propose_admin(&impostor, &new_admin);
    assert_eq!(result, Err(Ok(ShipmentError::Unauthorized)));
}

/// Only the proposed new admin can accept the handover.
#[test]
fn test_accept_admin_requires_proposed_admin() {
    let ctx = setup();
    let new_admin = Address::generate(&ctx.env);
    let impostor = Address::generate(&ctx.env);

    ctx.client.propose_admin(&ctx.admin, &new_admin);

    let result = ctx.client.try_accept_admin(&impostor);
    assert_eq!(result, Err(Ok(ShipmentError::Unauthorized)));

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

#[test]
fn test_initialize_without_admin_auth_fails() {
    let env = soroban_sdk::Env::default();
    let admin = Address::generate(&env);
    let id = env.register(crate::ShipmentContract {}, ());
    let client = crate::ShipmentContractClient::new(&env, &id);

    assert!(client.try_initialize(&admin).is_err());
}
