//! Event emission for the identity contract.
//!
//! See the workspace convention in `contracts/EVENTS.md`: every event carries
//! three topics — `(subject, action, key)` — and a payload that is the
//! post-transition snapshot of the entity the event is about.

use soroban_sdk::{symbol_short, Address, BytesN, Env, Symbol};

/// Topic #1 — the contract that emitted the event.
const SUBJECT: Symbol = symbol_short!("identity");

/// `(identity, registered, wallet)` → the bound user id hash.
pub fn registered(env: &Env, wallet: &Address, user_id_hash: &BytesN<32>) {
    // "registered" is 10 chars, past `symbol_short!`'s 9-char limit.
    env.events().publish(
        (SUBJECT, Symbol::new(env, "registered"), wallet.clone()),
        user_id_hash.clone(),
    );
}

/// `(identity, revoked, wallet)` → the user id hash that was unbound.
pub fn revoked(env: &Env, wallet: &Address, user_id_hash: &BytesN<32>) {
    env.events().publish(
        (SUBJECT, symbol_short!("revoked"), wallet.clone()),
        user_id_hash.clone(),
    );
}

/// `(identity, deregistered, wallet)` → the user id hash that was unbound.
///
/// Distinct from `revoked`: indexers can tell a wallet that left voluntarily
/// from one the admin sanctioned (#1856).
pub fn deregistered(env: &Env, wallet: &Address, user_id_hash: &BytesN<32>) {
    // "deregistered" is 12 chars, past `symbol_short!`'s 9-char limit.
    env.events().publish(
        (SUBJECT, Symbol::new(env, "deregistered"), wallet.clone()),
        user_id_hash.clone(),
    );
}

/// `(identity, updated, wallet)` → the new user id hash.
pub fn updated(env: &Env, wallet: &Address, user_id_hash: &BytesN<32>) {
    env.events().publish(
        (SUBJECT, symbol_short!("updated"), wallet.clone()),
        user_id_hash.clone(),
    );
}

/// `(identity, initialized)` → the admin that was set at deployment.
pub fn initialized(env: &Env, admin: &Address) {
    env.events().publish(
        (SUBJECT, Symbol::new(env, "initialized"), admin.clone()),
        admin.clone(),
    );
}

/// `(identity, admin_changed)` → the new admin address.
pub fn admin_changed(env: &Env, new_admin: &Address) {
    env.events().publish(
        (SUBJECT, Symbol::new(env, "admin_changed"), new_admin.clone()),
        new_admin.clone(),
    );
}

/// `(identity, admin_proposed)` → the proposed new admin awaiting acceptance.
pub fn admin_proposed(env: &Env, new_admin: &Address) {
    env.events().publish(
        (SUBJECT, Symbol::new(env, "admin_proposed"), new_admin.clone()),
        new_admin.clone(),
    );
}

/// `(identity, paused)` → the admin that paused the contract.
pub fn paused(env: &Env, admin: &Address) {
    env.events()
        .publish((SUBJECT, symbol_short!("paused"), admin.clone()), admin.clone());
}

/// `(identity, unpaused)` → the admin that unpaused the contract.
pub fn unpaused(env: &Env, admin: &Address) {
    env.events()
        .publish(
            (SUBJECT, symbol_short!("unpaused"), admin.clone()),
            admin.clone(),
        );
}
