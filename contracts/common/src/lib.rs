//! Workspace-shared policy constants for the FreightFlow contracts.
//!
//! Each contract crate compiles to a standalone Wasm blob, so contracts cannot
//! share logic with one another; any value or **type** that encodes
//! workspace-wide policy and must stay in sync across all five crates lives
//! here once and is imported by each contract instead of being re-declared.
//!
//! Shared contract types must be defined here rather than hand-copied: a
//! `#[contracttype]` struct is decoded by field name, so two divergent copies
//! of the same record fail at the cross-contract boundary.

#![no_std]

pub mod escrow;
pub mod shipment;

use soroban_sdk::{symbol_short, vec, Address, BytesN, Env, Symbol, TryFromVal, Val, Vec};

/// Shared storage keys for admin and pause state. Every crate stores its
/// admin address and pause flag under these same symbols, so the admin/pause
/// policy lives in `common` once instead of being copied into five crates.
/// Each contract has its own instance storage, so there is no
/// cross-contract collision.
pub const ADMIN_KEY: Symbol = symbol_short!("admin");
pub const PAUSED_KEY: Symbol = symbol_short!("paused");

/// Ledger-extended-ttl budget (~1 year at ~5s/ledger) applied to every
/// persistent-storage key the contracts write.
///
/// A workspace-wide TTL policy change (e.g. matching a different ledger close
/// time) is a single edit in this crate rather than five parallel edits in
/// each contract's `types.rs`.
pub const TTL_LEDGERS: u32 = 6_307_200;

/// Instance TTL is topped back up to [`INSTANCE_EXTEND_TO`] once it falls
/// below [`INSTANCE_BUMP_THRESHOLD`].
pub const INSTANCE_BUMP_THRESHOLD: u32 = TTL_LEDGERS / 2;
pub const INSTANCE_EXTEND_TO: u32 = TTL_LEDGERS;

/// Persistent entries are bumped only once they fall below [`TTL_THRESHOLD`],
/// and are extended back to [`TTL_EXTEND_TO`]. Keeping the threshold below
/// the extend target avoids re-bumping an entry on every access, which is
/// what happened when both values were `TTL_LEDGERS` (issue #2028).
///
/// ~30 days at a 5s ledger close time.
pub const TTL_THRESHOLD: u32 = 518_400;
pub const TTL_EXTEND_TO: u32 = TTL_LEDGERS;

/// Maximum number of entries returned by [`paginate`] in a single page.
pub const MAX_PAGE_SIZE: u32 = 1_000;

/// Slice `list[offset..offset+limit]`, clamped to the list's bounds, with
/// `limit` capped at [`MAX_PAGE_SIZE`] and `offset + limit` computed with
/// saturating arithmetic so a huge `limit` cannot panic (issue #2026).
pub fn paginate(env: &Env, list: Vec<u64>, offset: u32, limit: u32) -> Vec<u64> {
    let limit = limit.min(MAX_PAGE_SIZE);
    let mut paged = Vec::new(env);
    let len = list.len();

    if offset >= len {
        return paged;
    }

    let end = offset.saturating_add(limit).min(len);
    for i in offset..end {
        if let Some(item) = list.get(i) {
            paged.push_back(item);
        }
    }
    paged
}

/// Version of the code in this Wasm. Bump it in a release that needs `migrate`.
pub const CONTRACT_VERSION: u32 = 1;

const VERSION_KEY: Symbol = symbol_short!("version");

/// Keeps the instance entry (admin, pause flag, links) from being archived.
/// Call it from every state-changing entrypoint.
pub fn extend_instance_ttl(env: &Env) {
    env.storage()
        .instance()
        .extend_ttl(INSTANCE_BUMP_THRESHOLD, INSTANCE_EXTEND_TO);
}

/// Swaps the contract's Wasm and emits
/// `(subject, upgraded, contract address)`. The caller must
/// already have checked the admin's auth.
pub fn upgrade(env: &Env, subject: Symbol, new_wasm_hash: BytesN<32>) {
    env.events().publish(
        (subject, symbol_short!("upgraded"), env.current_contract_address()),
        new_wasm_hash.clone(),
    );
    env.deployer().update_current_contract_wasm(new_wasm_hash);
}

/// Version recorded in storage; contracts never migrated count as `1`.
pub fn version(env: &Env) -> u32 {
    env.storage().instance().get(&VERSION_KEY).unwrap_or(1)
}

/// Migration hook, run once after an upgrade. Add data migrations here.
/// Returns `false` when storage is already at [`CONTRACT_VERSION`].
pub fn migrate(env: &Env) -> bool {
    if env.storage().instance().has(&VERSION_KEY) && version(env) >= CONTRACT_VERSION {
        return false;
    }
    env.storage().instance().set(&VERSION_KEY, &CONTRACT_VERSION);
    true
}

/// Instance keys used before the admin/pause state moved to [`ADMIN_KEY`] and
/// [`PAUSED_KEY`]: the unit variants `DataKey::Admin` / `DataKey::Paused`, which
/// `#[contracttype]` encodes as a one-element `Vec<Symbol>`.
const LEGACY_ADMIN: Symbol = symbol_short!("Admin");
const LEGACY_PAUSED: Symbol = symbol_short!("Paused");

/// Reads `key`, falling back to the pre-#2025 location.
///
/// Without the fallback, upgrading a deployed contract in place would make it
/// look uninitialized: `initialize` would succeed again for any caller, handing
/// them the admin role, and a paused contract would silently resume.
fn get_or_legacy<T: TryFromVal<Env, Val>>(env: &Env, key: &Symbol, legacy: Symbol) -> Option<T> {
    let instance = env.storage().instance();
    if let Some(value) = instance.get(key) {
        return Some(value);
    }
    let legacy_key: Vec<Symbol> = vec![env, legacy];
    instance.get(&legacy_key)
}

/// Reads the stored admin address, if one has been initialized.
pub fn admin(env: &Env) -> Option<Address> {
    get_or_legacy(env, &ADMIN_KEY, LEGACY_ADMIN)
}

/// Requires that an admin is set and returns it, otherwise returns `error`.
/// The caller is responsible for `admin.require_auth()`.
pub fn require_admin<E>(env: &Env, error: E) -> Result<Address, E> {
    admin(env).ok_or(error)
}

/// Requires that the contract is not paused, otherwise returns `error`.
pub fn require_not_paused<E>(env: &Env, error: E) -> Result<(), E> {
    if get_or_legacy(env, &PAUSED_KEY, LEGACY_PAUSED).unwrap_or(false) {
        return Err(error);
    }
    Ok(())
}

/// Writes the pause flag. Callers should pair this with an event emission.
pub fn set_paused(env: &Env, paused: bool) {
    env.storage().instance().set(&PAUSED_KEY, &paused);
}
