//! Event emission for the document contract.
//!
//! See `contracts/EVENTS.md` for the workspace-wide convention. Every event
//! here is `(document, <action>, <document id>)` with the full post-transition
//! [`DocumentRecord`] as its payload.

use soroban_sdk::{symbol_short, Address, Env, Symbol};

use crate::types::DocumentRecord;

/// Topic #1 — the contract that emitted the event.
const SUBJECT: Symbol = symbol_short!("document");

/// `(document, registered, doc id)` → the stored record.
pub fn registered(env: &Env, doc: &DocumentRecord) {
    // "registered" is 10 chars, past `symbol_short!`'s 9-char limit.
    env.events().publish(
        (SUBJECT, Symbol::new(env, "registered"), doc.id),
        doc.clone(),
    );
}

/// `(document, verified, doc id)` → the record with its verification stamped.
pub fn verified(env: &Env, doc: &DocumentRecord) {
    env.events()
        .publish((SUBJECT, symbol_short!("verified"), doc.id), doc.clone());
}

/// `(document, flagged, doc id)` → the record with its verification reversed.
pub fn flagged(env: &Env, doc: &DocumentRecord) {
    env.events()
        .publish((SUBJECT, symbol_short!("flagged"), doc.id), doc.clone());
}

/// `(document, superseded, doc id)` → the id of the replacement document.
pub fn superseded(env: &Env, doc_id: u64, new_doc_id: u64) {
    env.events().publish(
        (SUBJECT, Symbol::new(env, "superseded"), doc_id),
        new_doc_id,
    );
}

/// `(document, initialized)` → the admin that was set at deployment.
pub fn initialized(env: &Env, admin: &Address) {
    env.events().publish(
        (SUBJECT, Symbol::new(env, "initialized"), admin.clone()),
        admin.clone(),
    );
}

/// `(document, admin_changed)` → the new admin address.
pub fn admin_changed(env: &Env, new_admin: &Address) {
    env.events().publish(
        (SUBJECT, Symbol::new(env, "admin_changed"), new_admin.clone()),
        new_admin.clone(),
    );
}

/// `(document, admin_proposed)` → the proposed new admin awaiting acceptance.
pub fn admin_proposed(env: &Env, new_admin: &Address) {
    env.events().publish(
        (SUBJECT, Symbol::new(env, "admin_proposed"), new_admin.clone()),
        new_admin.clone(),
    );
}

/// `(document, paused)` → the admin that paused the contract.
pub fn paused(env: &Env, admin: &Address) {
    env.events()
        .publish((SUBJECT, symbol_short!("paused"), admin.clone()), admin.clone());
}

/// `(document, unpaused)` → the admin that unpaused the contract.
pub fn unpaused(env: &Env, admin: &Address) {
    env.events()
        .publish(
            (SUBJECT, symbol_short!("unpaused"), admin.clone()),
            admin.clone(),
        );
}
