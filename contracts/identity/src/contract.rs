use common::{TTL_EXTEND_TO, TTL_THRESHOLD};
use soroban_sdk::{contract, contractimpl, Address, BytesN, Env, Vec};

use crate::errors::IdentityError;
use crate::events;
use crate::types::DataKey;

/// Maximum number of wallets that may be registered against one `user_id_hash`
/// at any given time. This bounds `unindex_wallet`'s O(n) read-modify-write
/// cost and `get_wallets_by_identity`'s read cost. Legitimate use cases
/// (a KYC'd user adding a second device, a corporate entity with a handful
/// of authorised wallets) are well below this ceiling.
pub const MAX_WALLETS_PER_HASH: u32 = 64;

#[contract]
pub struct IdentityContract;

#[contractimpl]
impl IdentityContract {
    /// One-time initialization — sets the admin.
    pub fn initialize(env: Env, admin: Address) -> Result<(), IdentityError> {
        admin.require_auth();
        if common::admin(&env).is_some() {
            return Err(IdentityError::AlreadyInitialized);
        }
        env.storage().instance().set(&common::ADMIN_KEY, &admin);
        common::set_paused(&env, false);
        common::extend_instance_ttl(&env);
        events::initialized(&env, &admin);
        Ok(())
    }

    /// Propose a new admin. Callable only by the current admin, starting a
    /// two-step handover completed by [`accept_admin`].
    pub fn propose_admin(
        env: Env,
        current_admin: Address,
        new_admin: Address,
    ) -> Result<(), IdentityError> {
        common::extend_instance_ttl(&env);
        let admin = common::require_admin(&env, IdentityError::NotInitialized)?;
        admin.require_auth();
        if admin != current_admin {
            return Err(IdentityError::Unauthorized);
        }
        if new_admin == current_admin {
            return Err(IdentityError::Unauthorized);
        }
        env.storage().instance().set(&DataKey::PendingAdmin, &new_admin);
        events::admin_proposed(&env, &new_admin);
        Ok(())
    }

    /// Accept a pending admin transfer. Callable only by the proposed new admin.
    pub fn accept_admin(env: Env, new_admin: Address) -> Result<(), IdentityError> {
        common::extend_instance_ttl(&env);
        new_admin.require_auth();
        let pending = env
            .storage()
            .instance()
            .get::<_, Address>(&DataKey::PendingAdmin)
            .ok_or(IdentityError::NoPendingAdmin)?;
        if pending != new_admin {
            return Err(IdentityError::Unauthorized);
        }
        env.storage().instance().set(&common::ADMIN_KEY, &new_admin);
        env.storage().instance().remove(&DataKey::PendingAdmin);
        events::admin_changed(&env, &new_admin);
        Ok(())
    }

    /// Cancel a pending admin transfer. Callable only by the current admin.
    pub fn cancel_admin(env: Env, current_admin: Address) -> Result<(), IdentityError> {
        common::extend_instance_ttl(&env);
        let admin = common::require_admin(&env, IdentityError::NotInitialized)?;
        admin.require_auth();
        if admin != current_admin {
            return Err(IdentityError::Unauthorized);
        }
        if !env.storage().instance().has(&DataKey::PendingAdmin) {
            return Err(IdentityError::NoPendingAdmin);
        }
        env.storage().instance().remove(&DataKey::PendingAdmin);
        Ok(())
    }

    /// Admin-only: pause all state-mutating entrypoints.
    pub fn pause(env: Env, admin: Address) -> Result<(), IdentityError> {
        common::extend_instance_ttl(&env);
        let current = common::require_admin(&env, IdentityError::NotInitialized)?;
        current.require_auth();
        if current != admin {
            return Err(IdentityError::Unauthorized);
        }
        common::set_paused(&env, true);
        events::paused(&env, &current);
        Ok(())
    }

    /// Admin-only: resume state-mutating entrypoints.
    pub fn unpause(env: Env, admin: Address) -> Result<(), IdentityError> {
        common::extend_instance_ttl(&env);
        let current = common::require_admin(&env, IdentityError::NotInitialized)?;
        current.require_auth();
        if current != admin {
            return Err(IdentityError::Unauthorized);
        }
        common::set_paused(&env, false);
        events::unpaused(&env, &current);
        Ok(())
    }

    /// Register a wallet → user_id_hash mapping.
    ///
    /// At most `MAX_WALLETS_PER_HASH` (64) wallets may be registered against
    /// one `user_id_hash` at a time. This bounds `unindex_wallet`'s O(n)
    /// rebuild cost (issue #1455) and the read cost of `get_wallets_by_identity`.
    /// Legitimate use cases (e.g. a KYC'd user registering multiple devices)
    /// are well below this ceiling.
    pub fn register_identity(
        env: Env,
        user_id_hash: BytesN<32>,
        wallet: Address,
    ) -> Result<(), IdentityError> {
        common::extend_instance_ttl(&env);
        wallet.require_auth();
        common::require_not_paused(&env, IdentityError::Paused)?;

        // #1857: an admin revocation has to stick. Deregistered wallets are
        // not marked, so only admin-revoked ones are blocked here.
        if env
            .storage()
            .persistent()
            .has(&DataKey::Revoked(wallet.clone()))
        {
            return Err(IdentityError::WalletRevoked);
        }

        if env
            .storage()
            .persistent()
            .has(&DataKey::Identity(wallet.clone()))
        {
            return Err(IdentityError::AlreadyRegistered);
        }

        // Enforce the per-hash wallet cap before appending to the index.
        Self::require_wallet_capacity(&env, &user_id_hash)?;

        env.storage()
            .persistent()
            .set(&DataKey::Identity(wallet.clone()), &user_id_hash);

        env.storage().persistent().extend_ttl(
            &DataKey::Identity(wallet.clone()),
            TTL_THRESHOLD,
            TTL_EXTEND_TO,
        );

        Self::index_wallet(&env, &user_id_hash, &wallet);

        events::registered(&env, &wallet, &user_id_hash);
        Ok(())
    }

    /// Replace the `user_id_hash` of an already-registered wallet, in one
    /// wallet-signed transaction — no admin `revoke_identity` required first,
    /// and no window in which the wallet has no registered identity.
    ///
    /// Fails with `NotRegistered` if `wallet` has no existing identity; use
    /// `register_identity` for a fresh registration instead.
    pub fn update_identity(
        env: Env,
        wallet: Address,
        new_user_id_hash: BytesN<32>,
    ) -> Result<(), IdentityError> {
        common::extend_instance_ttl(&env);
        wallet.require_auth();
        common::require_not_paused(&env, IdentityError::Paused)?;

        // A revoked wallet must not sidestep the tombstone by "updating" the
        // identity it no longer has — nor by keeping a stale record, though
        // `revoke_identity` removes that too.
        if env
            .storage()
            .persistent()
            .has(&DataKey::Revoked(wallet.clone()))
        {
            return Err(IdentityError::WalletRevoked);
        }

        let old_user_id_hash: BytesN<32> = env
            .storage()
            .persistent()
            .get(&DataKey::Identity(wallet.clone()))
            .ok_or(IdentityError::NotRegistered)?;

        // The per-hash cap has to hold on this path too. `register_identity`
        // checks it, but without a matching check here a wallet can move
        // itself into an already-full hash and many wallets can be pushed past
        // the ceiling by updating instead of registering, defeating the bound
        // that keeps `unindex_wallet` and the reverse lookup cheap (issue
        // #1680). Skipped when the hash is unchanged: `unindex_wallet` below
        // drops the wallet from the list before `index_wallet` re-adds it, so
        // the count cannot grow and the old record is still in place.
        if old_user_id_hash != new_user_id_hash {
            Self::require_wallet_capacity(&env, &new_user_id_hash)?;
        }

        env.storage()
            .persistent()
            .set(&DataKey::Identity(wallet.clone()), &new_user_id_hash);

        env.storage().persistent().extend_ttl(
            &DataKey::Identity(wallet.clone()),
            TTL_THRESHOLD,
            TTL_EXTEND_TO,
        );

        Self::unindex_wallet(&env, &old_user_id_hash, &wallet);
        Self::index_wallet(&env, &new_user_id_hash, &wallet);

        events::updated(&env, &wallet, &new_user_id_hash);
        Ok(())
    }

    /// Returns true if `wallet` has an attested, non-revoked identity (issue #2037).
    pub fn verify_identity(env: Env, wallet: Address) -> bool {
        if env.storage().persistent().has(&DataKey::Revoked(wallet.clone())) {
            return false;
        }
        env.storage().persistent().has(&DataKey::Attested(wallet))
    }

    /// Backward-compatible getter: raw registration exists (attested or not) (issue #2037).
    pub fn is_registered(env: Env, wallet: Address) -> bool {
        if env.storage().persistent().has(&DataKey::Revoked(wallet.clone())) {
            return false;
        }
        env.storage().persistent().has(&DataKey::Identity(wallet))
    }

    /// Admin attests a registered wallet identity (issue #2037).
    pub fn attest_identity(
        env: Env,
        admin: Address,
        wallet: Address,
        user_id_hash: BytesN<32>,
    ) -> Result<(), IdentityError> {
        common::extend_instance_ttl(&env);
        admin.require_auth();
        if admin != common::require_admin(&env, IdentityError::NotInitialized)? {
            return Err(IdentityError::Unauthorized);
        }
        common::require_not_paused(&env, IdentityError::Paused)?;
        let stored: BytesN<32> = env
            .storage()
            .persistent()
            .get(&DataKey::Identity(wallet.clone()))
            .ok_or(IdentityError::NotRegistered)?;
        if stored != user_id_hash {
            return Err(IdentityError::HashMismatch);
        }
        if env.storage().persistent().has(&DataKey::Revoked(wallet.clone())) {
            return Err(IdentityError::WalletRevoked);
        }
        env.storage().persistent().set(&DataKey::Attested(wallet.clone()), &true);
        env.storage()
            .persistent()
            .extend_ttl(&DataKey::Attested(wallet), TTL_THRESHOLD, TTL_EXTEND_TO);
        Ok(())
    }

    /// Returns the user_id_hash for `wallet`.
    pub fn get_user_identity(env: Env, wallet: Address) -> Result<BytesN<32>, IdentityError> {
        env.storage()
            .persistent()
            .get(&DataKey::Identity(wallet))
            .ok_or(IdentityError::NotRegistered)
    }

    /// Reverse lookup: every wallet currently registered against
    /// `user_id_hash`, paged by `offset`/`limit`.
    ///
    /// Returns at most `limit` wallet addresses starting at position `offset`
    /// in the registration-order list, clamped to the list's bounds. An empty
    /// `Vec` is returned when no wallets are registered or `offset` is past the
    /// end.
    ///
    /// Every other Vec-returning getter in this workspace (`get_documents_by_shipment`,
    /// `get_shipments_by_shipper`, `get_shipments_by_carrier`) already takes
    /// `offset`/`limit` and calls a `paginate` helper. This entrypoint now
    /// matches that convention, bounding its read cost regardless of how many
    /// wallets a single `user_id_hash` accumulates.
    pub fn get_wallets_by_identity(
        env: Env,
        user_id_hash: BytesN<32>,
        offset: u32,
        limit: u32,
    ) -> Vec<Address> {
        let all: Vec<Address> = env
            .storage()
            .persistent()
            .get(&DataKey::HashToWallets(user_id_hash))
            .unwrap_or_else(|| Vec::new(&env));

        // Slice [offset .. offset+limit], clamped to the list's actual length.
        let mut paged = Vec::new(&env);
        let len = all.len();

        if offset >= len {
            return paged;
        }

        let end = offset.saturating_add(limit.min(common::MAX_PAGE_SIZE)).min(len);
        for i in offset..end {
            if let Some(w) = all.get(i) {
                paged.push_back(w);
            }
        }
        paged
    }

    /// Admin-only: remove a wallet's identity record.
    pub fn revoke_identity(env: Env, wallet: Address) -> Result<(), IdentityError> {
        common::extend_instance_ttl(&env);
        common::require_admin(&env, IdentityError::NotInitialized)?.require_auth();
        common::require_not_paused(&env, IdentityError::Paused)?;

        let user_id_hash: BytesN<32> = env
            .storage()
            .persistent()
            .get(&DataKey::Identity(wallet.clone()))
            .ok_or(IdentityError::NotRegistered)?;

        env.storage()
            .persistent()
            .remove(&DataKey::Identity(wallet.clone()));

        Self::unindex_wallet(&env, &user_id_hash, &wallet);

        // #1857: tombstone the wallet so it cannot immediately re-register.
        // The marker lives under its own key, so the `Identity` record's
        // encoding and the reverse index are untouched.
        let revoked_key = DataKey::Revoked(wallet.clone());
        env.storage().persistent().set(&revoked_key, &true);
        env.storage()
            .persistent()
            .extend_ttl(&revoked_key, TTL_THRESHOLD, TTL_EXTEND_TO);

        events::revoked(&env, &wallet, &user_id_hash);
        Ok(())
    }

    /// Admin-only: clear the revocation marker so a wallet can register again.
    ///
    /// The counterpart to `revoke_identity` (#1857). It does not create an
    /// identity — the wallet still has to sign a fresh `register_identity`.
    pub fn reinstate_identity(env: Env, admin: Address, wallet: Address) -> Result<(), IdentityError> {
        common::extend_instance_ttl(&env);
        let stored_admin = common::require_admin(&env, IdentityError::NotInitialized)?;
        admin.require_auth();
        if admin != stored_admin {
            return Err(IdentityError::Unauthorized);
        }
        common::require_not_paused(&env, IdentityError::Paused)?;

        let revoked_key = DataKey::Revoked(wallet);
        if !env.storage().persistent().has(&revoked_key) {
            return Err(IdentityError::NotRevoked);
        }
        env.storage().persistent().remove(&revoked_key);
        Ok(())
    }

    /// Remove the caller's **own** identity record, authorised by the
    /// caller's own signature.
    ///
    /// Until now `revoke_identity` (admin-only) was the only way to remove a
    /// record, so a user whose key is compromised — or who simply wants to
    /// unlink a retired device, or to stop a `user_id_hash` from being
    /// correlatable with this wallet — had no option but to ask the platform.
    /// `update_identity` is not a substitute: it can only re-point the wallet
    /// at another hash, never remove the link entirely.
    ///
    /// This is the self-service counterpart to `revoke_identity`: it removes
    /// the same forward record and reverse index entry, but emits a distinct
    /// `deregistered` event so a voluntary exit is never indexed as an admin
    /// sanction (#1856). It also leaves no revocation marker, so the wallet
    /// may register again.
    ///
    /// Fails with `NotRegistered` if `wallet` has no identity to remove.
    pub fn deregister_identity(env: Env, wallet: Address) -> Result<(), IdentityError> {
        common::extend_instance_ttl(&env);
        wallet.require_auth();
        common::require_not_paused(&env, IdentityError::Paused)?;

        let user_id_hash: BytesN<32> = env
            .storage()
            .persistent()
            .get(&DataKey::Identity(wallet.clone()))
            .ok_or(IdentityError::NotRegistered)?;

        env.storage()
            .persistent()
            .remove(&DataKey::Identity(wallet.clone()));

        Self::unindex_wallet(&env, &user_id_hash, &wallet);

        // #1856: a voluntary exit is not an admin sanction. No tombstone is
        // written, so the wallet can register again later.
        events::deregistered(&env, &wallet, &user_id_hash);
        Ok(())
    }

    /// Add `wallet` to the reverse index for `user_id_hash`.
    fn index_wallet(env: &Env, user_id_hash: &BytesN<32>, wallet: &Address) {
        let key = DataKey::HashToWallets(user_id_hash.clone());
        let mut wallets: Vec<Address> = env
            .storage()
            .persistent()
            .get(&key)
            .unwrap_or_else(|| Vec::new(env));

        wallets.push_back(wallet.clone());
        env.storage().persistent().set(&key, &wallets);
        env.storage()
            .persistent()
            .extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
    }

    /// Remove `wallet` from the reverse index for `user_id_hash`, dropping
    /// the index entry entirely once it is empty.
    ///
    /// Also drops the wallet's attestation: it vouches for this exact wallet
    /// and hash pair, so revoking, deregistering or re-pointing the wallet must
    /// not leave it verified.
    fn unindex_wallet(env: &Env, user_id_hash: &BytesN<32>, wallet: &Address) {
        env.storage()
            .persistent()
            .remove(&DataKey::Attested(wallet.clone()));

        let key = DataKey::HashToWallets(user_id_hash.clone());
        let wallets: Vec<Address> = env
            .storage()
            .persistent()
            .get(&key)
            .unwrap_or_else(|| Vec::new(env));

        let mut remaining = Vec::new(env);
        for w in wallets.iter() {
            if w != *wallet {
                remaining.push_back(w);
            }
        }

        if remaining.is_empty() {
            env.storage().persistent().remove(&key);
        } else {
            env.storage().persistent().set(&key, &remaining);
            env.storage()
                .persistent()
                .extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
        }
    }

    /// Fail unless `user_id_hash` has room for one more wallet.
    ///
    /// Shared by `register_identity` and `update_identity` so the ceiling
    /// cannot be enforced on one entrypoint and forgotten on the other. The
    /// bound exists to keep `unindex_wallet`'s O(n) rebuild and the read cost
    /// of `get_wallets_by_identity` predictable.
    fn require_wallet_capacity(
        env: &Env,
        user_id_hash: &BytesN<32>,
    ) -> Result<(), IdentityError> {
        let existing: Vec<Address> = env
            .storage()
            .persistent()
            .get(&DataKey::HashToWallets(user_id_hash.clone()))
            .unwrap_or_else(|| Vec::new(env));
        if existing.len() >= MAX_WALLETS_PER_HASH {
            return Err(IdentityError::WalletLimitReached);
        }
        Ok(())
    }

    /// Admin-only: replace this contract's Wasm, keeping its address and storage.
    /// Allowed while paused so a fix can ship during an incident.
    pub fn upgrade(env: Env, new_wasm_hash: BytesN<32>) -> Result<(), IdentityError> {
        common::require_admin(&env, IdentityError::NotInitialized)?.require_auth();
        common::extend_instance_ttl(&env);
        common::upgrade(&env, soroban_sdk::symbol_short!("identity"), new_wasm_hash);
        Ok(())
    }

    /// Admin-only: migration hook to call once after `upgrade`.
    pub fn migrate(env: Env) -> Result<bool, IdentityError> {
        common::require_admin(&env, IdentityError::NotInitialized)?.require_auth();
        common::extend_instance_ttl(&env);
        Ok(common::migrate(&env))
    }

    /// The storage version last recorded by `migrate`.
    pub fn get_version(env: Env) -> u32 {
        common::version(&env)
    }
}
