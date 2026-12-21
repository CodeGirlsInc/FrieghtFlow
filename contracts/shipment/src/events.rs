//! Event emission for the shipment contract.
//!
//! See `contracts/EVENTS.md` for the workspace-wide convention. Every event
//! here is `(shipment, <action>, <shipment id>)` with the full post-transition
//! [`Shipment`] record as its payload, so an indexer never has to read
//! contract storage to learn the new state.

use soroban_sdk::{symbol_short, Address, Env, Symbol};

use crate::types::Shipment;

/// Topic #1 — the contract that emitted the event.
const SUBJECT: Symbol = symbol_short!("shipment");

fn publish(env: &Env, action: Symbol, shipment: &Shipment) {
    env.events()
        .publish((SUBJECT, action, shipment.id), shipment.clone());
}

pub fn created(env: &Env, shipment: &Shipment) {
    publish(env, symbol_short!("created"), shipment);
}

pub fn updated(env: &Env, shipment: &Shipment) {
    publish(env, symbol_short!("updated"), shipment);
}

pub fn accepted(env: &Env, shipment: &Shipment) {
    publish(env, symbol_short!("accepted"), shipment);
}

pub fn in_transit(env: &Env, shipment: &Shipment) {
    publish(env, symbol_short!("intransit"), shipment);
}

pub fn delivered(env: &Env, shipment: &Shipment) {
    publish(env, symbol_short!("delivered"), shipment);
}

pub fn completed(env: &Env, shipment: &Shipment) {
    publish(env, symbol_short!("completed"), shipment);
}

pub fn disputed(env: &Env, shipment: &Shipment) {
    publish(env, symbol_short!("disputed"), shipment);
}

pub fn resolved(env: &Env, shipment: &Shipment) {
    publish(env, symbol_short!("resolved"), shipment);
}

pub fn cancelled(env: &Env, shipment: &Shipment) {
    publish(env, symbol_short!("cancelled"), shipment);
}

/// A carrier withdrew from an accepted shipment before pickup (#1864).
pub fn released(env: &Env, shipment: &Shipment) {
    publish(env, symbol_short!("released"), shipment);
}

/// A shipment expired after its expiry timestamp (issue #2032).
pub fn expired(env: &Env, shipment: &Shipment) {
    publish(env, symbol_short!("expired"), shipment);
}

/// `(shipment, initialized)` → the admin that was set at deployment.
pub fn initialized(env: &Env, admin: &Address) {
    env.events().publish(
        (SUBJECT, Symbol::new(env, "initialized"), admin.clone()),
        admin.clone(),
    );
}

/// `(shipment, admin_changed)` → the new admin address.
pub fn admin_changed(env: &Env, new_admin: &Address) {
    env.events().publish(
        (SUBJECT, Symbol::new(env, "admin_changed"), new_admin.clone()),
        new_admin.clone(),
    );
}

/// `(shipment, admin_proposed)` → the proposed new admin awaiting acceptance.
pub fn admin_proposed(env: &Env, new_admin: &Address) {
    env.events().publish(
        (SUBJECT, Symbol::new(env, "admin_proposed"), new_admin.clone()),
        new_admin.clone(),
    );
}

/// `(shipment, paused)` → the admin that paused the contract.
pub fn paused(env: &Env, admin: &Address) {
    env.events()
        .publish((SUBJECT, symbol_short!("paused"), admin.clone()), admin.clone());
}

/// `(shipment, unpaused)` → the admin that unpaused the contract.
pub fn unpaused(env: &Env, admin: &Address) {
    env.events()
        .publish(
            (SUBJECT, symbol_short!("unpaused"), admin.clone()),
            admin.clone(),
        );
}
