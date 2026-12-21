use super::{setup, AMOUNT, SHIPMENT_ID};
use crate::test::{emitted, emitted_key};
use soroban_sdk::{testutils::Address as _, Address, TryFromVal};

#[test]
fn test_sweep_transfers_only_excess_and_emits_event() {
    let ctx = setup(AMOUNT * 2);
    ctx.fund();

    let excess = AMOUNT / 2;
    ctx.token()
        .transfer(&ctx.shipper, &ctx.client.address, &excess);
    let treasury = Address::generate(&ctx.env);
    ctx.client.set_treasury(&treasury);

    let swept = ctx.client.sweep_excess(&treasury);
    assert_eq!(swept, excess);
    assert_eq!(ctx.token().balance(&treasury), excess);
    assert_eq!(ctx.token().balance(&ctx.client.address), AMOUNT);
    assert_eq!(ctx.client.get_total_locked(), AMOUNT);

    let topic_to: Address = emitted_key(&ctx.env, &ctx.client.address, "swept");
    assert_eq!(topic_to, treasury);
    let events = emitted(&ctx.env, &ctx.client.address, "swept");
    assert_eq!(events.len(), 1);
    assert_eq!(
        i128::try_from_val(&ctx.env, &events.get_unchecked(0)).unwrap(),
        excess
    );

    // The locked balance remains available for the ordinary settlement path.
    ctx.client.release_payment(&SHIPMENT_ID);
    assert_eq!(ctx.token().balance(&ctx.carrier), AMOUNT);
}

#[test]
fn test_sweep_without_excess_does_not_transfer_locked_funds() {
    let ctx = setup(AMOUNT);
    ctx.fund();

    let recipient = Address::generate(&ctx.env);
    assert_eq!(ctx.client.sweep_excess(&recipient), 0);
    assert_eq!(ctx.token().balance(&recipient), 0);
    assert_eq!(ctx.token().balance(&ctx.client.address), AMOUNT);
    assert_eq!(ctx.client.get_total_locked(), AMOUNT);
}

#[test]
fn test_sweep_requires_admin_authorization() {
    let ctx = setup(AMOUNT * 2);
    ctx.fund();

    let excess = AMOUNT / 2;
    ctx.token()
        .transfer(&ctx.shipper, &ctx.client.address, &excess);
    let recipient = Address::generate(&ctx.env);

    ctx.env.set_auths(&[]);
    assert!(ctx.client.try_sweep_excess(&recipient).is_err());
    assert_eq!(ctx.token().balance(&ctx.client.address), AMOUNT + excess);
    assert_eq!(ctx.client.get_total_locked(), AMOUNT);
}
