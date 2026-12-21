//! Event emission for the escrow contract.
//!
//! See `contracts/EVENTS.md` for the workspace-wide convention. Every event
//! here is `(escrow, <action>, <shipment id>)` with the full post-transition
//! [`EscrowRecord`] as its payload.

use soroban_sdk::{symbol_short, Address, Env, Symbol};

use crate::types::EscrowRecord;

/// Topic #1 — the contract that emitted the event.
const SUBJECT: Symbol = symbol_short!("escrow");

fn publish(env: &Env, action: Symbol, record: &EscrowRecord) {
    env.events()
        .publish((SUBJECT, action, record.shipment_id), record.clone());
}

pub fn funded(env: &Env, record: &EscrowRecord) {
    publish(env, symbol_short!("funded"), record);
}

pub fn released(env: &Env, record: &EscrowRecord) {
    publish(env, symbol_short!("released"), record);
}

pub fn refunded(env: &Env, record: &EscrowRecord) {
    publish(env, symbol_short!("refunded"), record);
}

pub fn disputed(env: &Env, record: &EscrowRecord) {
    publish(env, symbol_short!("disputed"), record);
}

pub fn resolved(env: &Env, record: &EscrowRecord) {
    publish(env, symbol_short!("resolved"), record);
}

/// `(escrow, initialized)` → the admin that was set at deployment.
pub fn initialized(env: &Env, admin: &Address) {
    env.events().publish(
        (SUBJECT, Symbol::new(env, "initialized"), admin.clone()),
        admin.clone(),
    );
}

/// `(escrow, admin_changed)` → the new admin address.
pub fn admin_changed(env: &Env, new_admin: &Address) {
    env.events().publish(
        (SUBJECT, Symbol::new(env, "admin_changed"), new_admin.clone()),
        new_admin.clone(),
    );
}

/// `(escrow, admin_proposed)` → the proposed new admin awaiting acceptance.
pub fn admin_proposed(env: &Env, new_admin: &Address) {
    env.events().publish(
        (
            SUBJECT,
            Symbol::new(env, "admin_proposed"),
            new_admin.clone(),
        ),
        new_admin.clone(),
    );
}

/// `(escrow, paused)` → the admin that paused the contract.
pub fn paused(env: &Env, admin: &Address) {
    env.events()
        .publish((SUBJECT, symbol_short!("paused"), admin.clone()), admin.clone());
}

/// `(escrow, unpaused)` → the admin that unpaused the contract.
pub fn unpaused(env: &Env, admin: &Address) {
    env.events()
        .publish(
            (SUBJECT, symbol_short!("unpaused"), admin.clone()),
            admin.clone(),
        );
}

/// `(escrow, treasury)` → the new fee recipient.
pub fn treasury_set(env: &Env, treasury: &Address) {
    env.events()
        .publish((SUBJECT, symbol_short!("treasury")), treasury.clone());
}

pub fn max_fee_set(env: &Env, max_fee_bps: u32) {
    env.events()
        .publish((SUBJECT, symbol_short!("maxfee")), max_fee_bps);
}

/// `(escrow, swept, destination)` → the amount transferred from excess balance.
pub fn excess_swept(env: &Env, to: &Address, amount: i128) {
    env.events()
        .publish((SUBJECT, symbol_short!("swept"), to.clone()), amount);
}
