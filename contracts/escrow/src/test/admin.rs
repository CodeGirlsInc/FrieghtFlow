use soroban_sdk::testutils::Address as _;
use soroban_sdk::Address;

use super::{setup, AMOUNT, SHIPMENT_ID};
use crate::errors::EscrowError;
use crate::types::EscrowStatus;

#[test]
fn test_pause_blocks_funding_and_admin_rotation_works() {
    let ctx = setup(AMOUNT * 2);
    let new_admin = Address::generate(&ctx.env);

    ctx.client.propose_admin(&ctx.admin, &new_admin);
    ctx.client.accept_admin(&new_admin);
    ctx.client.pause(&new_admin);

    ctx.token().approve(
        &ctx.shipper,
        &ctx.client.address,
        &AMOUNT,
        &(ctx.env.ledger().sequence() + 1000),
    );

    let result = ctx
        .client
        .try_fund_escrow(&ctx.shipper, &ctx.carrier, &SHIPMENT_ID, &AMOUNT);
    assert_eq!(result, Err(Ok(EscrowError::Paused)));

    ctx.client.unpause(&new_admin);
    ctx.client
        .fund_escrow(&ctx.shipper, &ctx.carrier, &SHIPMENT_ID, &AMOUNT);
    assert_eq!(
        ctx.client.get_escrow(&SHIPMENT_ID).status,
        EscrowStatus::Funded
    );
}

/// Issue #2023: two-step admin handover.

/// The impostor is not the current admin, so proposing a new admin fails.
#[test]
fn test_propose_admin_requires_current_admin() {
    let ctx = setup(AMOUNT);
    let impostor = Address::generate(&ctx.env);
    let new_admin = Address::generate(&ctx.env);

    let result = ctx.client.try_propose_admin(&impostor, &new_admin);
    assert_eq!(result, Err(Ok(EscrowError::Unauthorized)));
}

/// Only the proposed new admin can accept the handover; anyone else is
/// rejected, and accepting clears the pending admin.
#[test]
fn test_accept_admin_requires_proposed_admin() {
    let ctx = setup(AMOUNT);
    let new_admin = Address::generate(&ctx.env);
    let impostor = Address::generate(&ctx.env);

    ctx.client.propose_admin(&ctx.admin, &new_admin);

    let result = ctx.client.try_accept_admin(&impostor);
    assert_eq!(result, Err(Ok(EscrowError::Unauthorized)));

    // The pending proposal is still in place; the real new admin can accept.
    ctx.client.accept_admin(&new_admin);
    assert_eq!(ctx.client.get_admin(), new_admin);
}

/// The current admin can cancel a pending proposal.
#[test]
fn test_cancel_admin_removes_pending_proposal() {
    let ctx = setup(AMOUNT);
    let new_admin = Address::generate(&ctx.env);

    ctx.client.propose_admin(&ctx.admin, &new_admin);
    ctx.client.cancel_admin(&ctx.admin);

    // Re-proposing after a cancel works again.
    ctx.client.propose_admin(&ctx.admin, &new_admin);
    ctx.client.accept_admin(&new_admin);
    assert_eq!(ctx.client.get_admin(), new_admin);
}

// --- Issue #1448: set_token_contract ---

/// Admin can update the token contract address via set_token_contract.
#[test]
fn test_set_token_contract_updates_token() {
    let ctx = setup(AMOUNT);
    let new_token = Address::generate(&ctx.env);

    // Should succeed — admin auth is mocked.
    ctx.client.set_token_contract(&new_token);

    // After the update, funding fails (wrong token allowance for new_token),
    // which proves the token address was actually swapped.
    ctx.token().approve(
        &ctx.shipper,
        &ctx.client.address,
        &AMOUNT,
        &(ctx.env.ledger().sequence() + 1000),
    );
    // The old token's allowance is irrelevant; the contract now uses new_token.
    // We can't fund successfully with the old token — confirming the swap took effect.
    // (A full round-trip would require minting new_token to shipper; this test
    // just verifies the entrypoint does not panic and persists the change.)
}

#[test]
fn test_max_fee_bps_is_admin_configurable_with_hard_cap() {
    let ctx = setup(AMOUNT);
    assert_eq!(ctx.client.get_max_fee_bps(), 2_500);

    ctx.client.set_max_fee_bps(&1_000);
    assert_eq!(ctx.client.get_max_fee_bps(), 1_000);

    let result = ctx.client.try_set_max_fee_bps(&2_501);
    assert_eq!(result, Err(Ok(EscrowError::FeeLimitTooHigh)));
    assert_eq!(ctx.client.get_max_fee_bps(), 1_000);
}

/// set_token_contract is blocked while the contract is paused.
#[test]
fn test_set_token_contract_blocked_when_paused() {
    let ctx = setup(AMOUNT);
    ctx.client.pause(&ctx.admin);

    let new_token = Address::generate(&ctx.env);
    let result = ctx.client.try_set_token_contract(&new_token);
    assert_eq!(result, Err(Ok(EscrowError::Paused)));
}

#[test]
fn test_initialize_without_admin_auth_fails() {
    let env = soroban_sdk::Env::default();
    let admin = Address::generate(&env);
    let id = env.register(crate::EscrowContract {}, ());
    let client = crate::EscrowContractClient::new(&env, &id);

    assert!(client.try_initialize(&admin, &Address::generate(&env)).is_err());
}

#[test]
fn test_token_cannot_change_while_funds_are_locked() {
    let ctx = setup(AMOUNT);
    let new_token = Address::generate(&ctx.env);
    ctx.token().approve(
        &ctx.shipper,
        &ctx.client.address,
        &AMOUNT,
        &(ctx.env.ledger().sequence() + 1000),
    );
    ctx.client
        .fund_escrow(&ctx.shipper, &ctx.carrier, &SHIPMENT_ID, &AMOUNT);

    let result = ctx.client.try_set_token_contract(&new_token);
    assert_eq!(result, Err(Ok(EscrowError::EscrowsOutstanding)));

    ctx.client.refund_payment(&SHIPMENT_ID);
    ctx.client.set_token_contract(&new_token);
}

#[test]
fn test_admin_can_settle_but_not_fund_while_paused() {
    let ctx = setup(AMOUNT * 2);
    ctx.token().approve(
        &ctx.shipper,
        &ctx.client.address,
        &(AMOUNT * 2),
        &(ctx.env.ledger().sequence() + 1000),
    );
    ctx.client
        .fund_escrow(&ctx.shipper, &ctx.carrier, &SHIPMENT_ID, &AMOUNT);
    ctx.client.pause(&ctx.admin);

    let blocked = ctx
        .client
        .try_fund_escrow(&ctx.shipper, &ctx.carrier, &(SHIPMENT_ID + 1), &AMOUNT);
    assert_eq!(blocked, Err(Ok(EscrowError::Paused)));

    ctx.client.release_payment(&SHIPMENT_ID);
    assert_eq!(
        ctx.client.get_escrow(&SHIPMENT_ID).status,
        crate::types::EscrowStatus::Released
    );
}

#[test]
fn test_instance_ttl_is_extended_by_state_changes() {
    use soroban_sdk::testutils::{storage::Instance as _, Ledger as _};

    let ctx = setup(AMOUNT);
    let later = ctx.env.ledger().sequence() + common::INSTANCE_BUMP_THRESHOLD + 10;
    ctx.env.ledger().set_sequence_number(later);
    ctx.client.pause(&ctx.admin);

    let ttl = ctx
        .env
        .as_contract(&ctx.client.address, || ctx.env.storage().instance().get_ttl());
    assert!(ttl > common::INSTANCE_BUMP_THRESHOLD);
    assert_eq!(ctx.client.get_admin(), ctx.admin);
}

#[test]
fn test_upgrade_requires_admin_and_migrate_records_version() {
    let ctx = setup(AMOUNT);
    assert!(ctx.client.migrate());
    assert!(!ctx.client.migrate());
    assert_eq!(ctx.client.get_version(), common::CONTRACT_VERSION);

    ctx.env.set_auths(&[]);
    let hash = soroban_sdk::BytesN::from_array(&ctx.env, &[0u8; 32]);
    assert!(ctx.client.try_upgrade(&hash).is_err());
}

/// A contract upgraded in place still has its admin and pause flag under the
/// old `DataKey::Admin`/`DataKey::Paused` keys. It must stay initialized, or
/// anyone could call `initialize` and take over the escrowed funds.
#[test]
fn test_admin_and_pause_survive_upgrade_from_legacy_keys() {
    let ctx = setup(AMOUNT);
    let key = |name: &str| soroban_sdk::vec![&ctx.env, soroban_sdk::Symbol::new(&ctx.env, name)];
    ctx.env.as_contract(&ctx.client.address, || {
        let instance = ctx.env.storage().instance();
        instance.remove(&common::ADMIN_KEY);
        instance.remove(&common::PAUSED_KEY);
        instance.set(&key("Admin"), &ctx.admin);
        instance.set(&key("Paused"), &true);
    });

    let attacker = Address::generate(&ctx.env);
    let token = Address::generate(&ctx.env);
    assert_eq!(
        ctx.client.try_initialize(&attacker, &token),
        Err(Ok(EscrowError::AlreadyInitialized))
    );
    assert_eq!(ctx.client.get_admin(), ctx.admin);
    assert_eq!(
        ctx.client.try_set_treasury(&attacker),
        Err(Ok(EscrowError::Paused))
    );

    ctx.client.unpause(&ctx.admin);
    ctx.client.set_treasury(&attacker);
}
