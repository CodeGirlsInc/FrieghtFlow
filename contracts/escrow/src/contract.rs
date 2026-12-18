//! The contract's ABI surface.
//!
//! Every entrypoint is declared here in one `#[contractimpl]` block so the
//! externally callable interface can be read in one place; the logic behind
//! each one lives in [`crate::funding`] or [`crate::settlement`].

use soroban_sdk::{contract, contractimpl, Address, BytesN, Env};

use crate::errors::EscrowError;
use crate::types::{DataKey, EscrowRecord};
use crate::{events, funding, settlement, storage};

#[contract]
pub struct EscrowContract;

#[contractimpl]
impl EscrowContract {
    /// One-time initialisation.  `token_contract` is the SEP-41 token address
    /// (e.g. the Stellar native-XLM wrapper contract on Soroban).
    pub fn initialize(
        env: Env,
        admin: Address,
        token_contract: Address,
    ) -> Result<(), EscrowError> {
        admin.require_auth();
        if env.storage().instance().has(&DataKey::Admin) {
            return Err(EscrowError::AlreadyInitialized);
        }
        env.storage().instance().set(&DataKey::Admin, &admin);
        // Default the treasury to the admin so existing deployments keep
        // paying fees to the same address until it is explicitly changed.
        env.storage().instance().set(&DataKey::Treasury, &admin);
        env.storage().instance().set(&DataKey::Paused, &false);
        env.storage()
            .instance()
            .set(&DataKey::TokenContract, &token_contract);
        env.storage()
            .instance()
            .set(&DataKey::MaxFeeBps, &storage::DEFAULT_MAX_FEE_BPS);
        common::extend_instance_ttl(&env);
        Ok(())
    }

    /// Transfer admin rights to a new address. Callable only by the current admin.
    pub fn rotate_admin(
        env: Env,
        current_admin: Address,
        new_admin: Address,
    ) -> Result<(), EscrowError> {
        common::extend_instance_ttl(&env);
        current_admin.require_auth();
        if current_admin != storage::admin(&env)? {
            return Err(EscrowError::Unauthorized);
        }
        env.storage().instance().set(&DataKey::Admin, &new_admin);
        Ok(())
    }

    /// Admin-only: pause all state-mutating entrypoints.
    pub fn pause(env: Env, admin: Address) -> Result<(), EscrowError> {
        common::extend_instance_ttl(&env);
        admin.require_auth();
        if admin != storage::admin(&env)? {
            return Err(EscrowError::Unauthorized);
        }
        env.storage().instance().set(&DataKey::Paused, &true);
        Ok(())
    }

    /// Admin-only: resume state-mutating entrypoints.
    pub fn unpause(env: Env, admin: Address) -> Result<(), EscrowError> {
        common::extend_instance_ttl(&env);
        admin.require_auth();
        if admin != storage::admin(&env)? {
            return Err(EscrowError::Unauthorized);
        }
        env.storage().instance().set(&DataKey::Paused, &false);
        Ok(())
    }

    /// Admin-only: configure the shipment contract allowed to settle escrow
    /// atomically.
    ///
    /// This records configuration only. It does **not** change who may settle:
    /// [`storage::require_settlement_authority`] requires the platform admin
    /// whether or not an address is set here, so calling this can no longer
    /// revoke the admin's settlement authority (issue #1673).
    ///
    /// The previous comment claimed "the platform admin remains supported for
    /// custody-model compatibility" while the code did the opposite — the admin
    /// check was skipped whenever this value was set, so a single call to this
    /// entrypoint silently broke every backend settlement path.
    ///
    /// Settling from the shipment contract itself needs a separate admin- and
    /// contract-authorised entrypoint, or invoker detection once soroban-sdk
    /// exposes it again; see the note on
    /// [`storage::require_settlement_authority`].
    pub fn set_shipment_contract(env: Env, shipment_contract: Address) -> Result<(), EscrowError> {
        common::extend_instance_ttl(&env);
        storage::admin(&env)?.require_auth();
        storage::require_not_paused(&env)?;
        env.storage()
            .instance()
            .set(&DataKey::ShipmentContract, &shipment_contract);
        Ok(())
    }

    /// Admin-only: update the SEP-41 token contract address.
    ///
    /// `initialize` sets `DataKey::TokenContract` once; without this entrypoint
    /// there is no in-place recovery path if the token is redeployed (e.g. a
    /// migrated SEP-41 wrapper or a redeployed asset contract). Mirrors the
    /// pattern already shipped for `set_authorized_contract` in the reputation
    /// crate (closed issue [CONTRACT-64]).
    ///
    /// Requires admin auth and the contract to be unpaused, consistent with
    /// `set_shipment_contract` in this same crate.
    pub fn set_token_contract(env: Env, new_token: Address) -> Result<(), EscrowError> {
        common::extend_instance_ttl(&env);
        storage::admin(&env)?.require_auth();
        storage::require_not_paused(&env)?;
        if storage::total_locked(&env) > 0 {
            return Err(EscrowError::EscrowsOutstanding);
        }
        env.storage()
            .instance()
            .set(&DataKey::TokenContract, &new_token);
        Ok(())
    }

    /// Admin-only: set the address that receives cancellation fees.
    ///
    /// Kept separate from `Admin` so rotating the operational admin key does
    /// not redirect platform revenue. Requires admin auth and an unpaused
    /// contract, and emits a `treasury` event recording the new address.
    pub fn set_treasury(env: Env, treasury: Address) -> Result<(), EscrowError> {
        common::extend_instance_ttl(&env);
        storage::admin(&env)?.require_auth();
        storage::require_not_paused(&env)?;
        env.storage().instance().set(&DataKey::Treasury, &treasury);
        events::treasury_set(&env, &treasury);
        Ok(())
    }

    /// Read the address that receives cancellation fees.
    pub fn get_treasury(env: Env) -> Result<Address, EscrowError> {
        storage::treasury(&env)
    }

    /// Admin-only: set the maximum cancellation fee in basis points.
    /// The hard ceiling is 2,500 bps (25%), matching the published backend
    /// cancellation tiers.
    pub fn set_max_fee_bps(env: Env, max_fee_bps: u32) -> Result<(), EscrowError> {
        common::extend_instance_ttl(&env);
        storage::admin(&env)?.require_auth();
        storage::require_not_paused(&env)?;
        if max_fee_bps > storage::HARD_MAX_FEE_BPS {
            return Err(EscrowError::FeeLimitTooHigh);
        }
        env.storage()
            .instance()
            .set(&DataKey::MaxFeeBps, &max_fee_bps);
        events::max_fee_set(&env, max_fee_bps);
        Ok(())
    }

    /// Read the configured maximum cancellation fee in basis points.
    pub fn get_max_fee_bps(env: Env) -> u32 {
        storage::max_fee_bps(&env)
    }

    /// Shipper locks funds for a shipment. See [`funding::fund`].
    pub fn fund_escrow(
        env: Env,
        shipper: Address,
        carrier: Address,
        shipment_id: u64,
        amount: i128,
    ) -> Result<(), EscrowError> {
        common::extend_instance_ttl(&env);
        funding::fund(&env, shipper, carrier, shipment_id, amount)
    }

    /// Pay the carrier. See [`settlement::release`].
    pub fn release_payment(env: Env, shipment_id: u64) -> Result<(), EscrowError> {
        common::extend_instance_ttl(&env);
        settlement::release(&env, shipment_id)
    }

    /// Return the funds to the shipper. See [`settlement::refund`].
    pub fn refund_payment(env: Env, shipment_id: u64) -> Result<(), EscrowError> {
        common::extend_instance_ttl(&env);
        settlement::refund(&env, shipment_id)
    }

    /// Cancel a shipment, retaining `fee_amount` (in the token's base unit)
    /// for the platform and returning the remainder to the shipper. A
    /// `fee_amount` of `0` is a full refund. See
    /// [`settlement::refund_with_fee`].
    pub fn refund_payment_with_fee(
        env: Env,
        shipment_id: u64,
        fee_amount: i128,
    ) -> Result<(), EscrowError> {
        common::extend_instance_ttl(&env);
        settlement::refund_with_fee(&env, shipment_id, fee_amount)
    }

    /// Either party disputes the escrow. See [`settlement::raise_dispute`].
    pub fn raise_dispute(env: Env, caller: Address, shipment_id: u64) -> Result<(), EscrowError> {
        common::extend_instance_ttl(&env);
        settlement::raise_dispute(&env, caller, shipment_id)
    }

    /// Admin resolves a dispute. See [`settlement::resolve_dispute`].
    pub fn resolve_dispute(
        env: Env,
        shipment_id: u64,
        release_to_carrier: bool,
    ) -> Result<(), EscrowError> {
        common::extend_instance_ttl(&env);
        settlement::resolve_dispute(&env, shipment_id, release_to_carrier)
    }

    /// Admin settles a dispute with an explicit carrier share. See
    /// [`settlement::resolve_dispute_split`]. `0` refunds the shipper in full;
    /// `amount` pays the carrier in full; anything between splits the escrow.
    pub fn resolve_dispute_split(
        env: Env,
        shipment_id: u64,
        carrier_amount: i128,
    ) -> Result<(), EscrowError> {
        common::extend_instance_ttl(&env);
        settlement::resolve_dispute_split(&env, shipment_id, carrier_amount)
    }

    pub fn get_escrow(env: Env, shipment_id: u64) -> Result<EscrowRecord, EscrowError> {
        storage::load(&env, shipment_id)
    }

    /// The platform fee (in base units) retained the last time this escrow
    /// was settled as a partial refund, or `0` if it has not been.
    ///
    /// Lets the backend's escrow reconciliation confirm that the fee it
    /// recorded off-chain matches what the contract actually paid out.
    pub fn get_settlement_fee(env: Env, shipment_id: u64) -> i128 {
        storage::settlement_fee(&env, shipment_id)
    }

    /// The ledger timestamp at which this escrow's dispute was raised, or
    /// `0` if it has never been disputed.
    pub fn get_disputed_at(env: Env, shipment_id: u64) -> u64 {
        storage::disputed_at(&env, shipment_id)
    }

    /// Carrier amount from the last partial dispute settlement, or `0`.
    /// The shipper's share is `get_escrow(id).amount - this value`.
    pub fn get_dispute_split(env: Env, shipment_id: u64) -> i128 {
        storage::dispute_split(&env, shipment_id)
    }

    /// Read the configured admin address.
    ///
    /// Lets external callers (e.g. the backend's Soroban integration layer)
    /// verify their loaded signing keypair actually matches this contract's
    /// admin at startup, instead of discovering a mismatch on first real
    /// admin-gated call.
    pub fn get_admin(env: Env) -> Result<Address, EscrowError> {
        storage::admin(&env)
    }

    /// The **pooled** token balance of this contract, not the amount held for
    /// any single shipment: it includes every live escrow plus any dust or
    /// direct transfers. Use `get_escrow(shipment_id).amount` for one escrow
    /// and `get_total_locked()` for the sum of all unsettled escrows (#1862).
    pub fn get_balance(env: Env) -> Result<i128, EscrowError> {
        let token = storage::token(&env)?;
        Ok(token.balance(&env.current_contract_address()))
    }

    /// Sum of the amounts in every `Funded`/`Disputed` escrow. The core
    /// reconciliation invariant is `get_balance() >= get_total_locked()`;
    /// direct token transfers can only make the left side larger (#1862).
    pub fn get_total_locked(env: Env) -> i128 {
        storage::total_locked(&env)
    }

    /// Admin-only: transfer the token balance not backing funded or disputed
    /// escrows to `to` (normally the configured treasury).
    pub fn sweep_excess(env: Env, to: Address) -> Result<i128, EscrowError> {
        common::extend_instance_ttl(&env);
        storage::admin(&env)?.require_auth();

        let contract = env.current_contract_address();
        let balance = storage::token(&env)?.balance(&contract);
        let excess = balance.saturating_sub(storage::total_locked(&env));
        if excess > 0 {
            storage::token(&env)?.transfer(&contract, &to, &excess);
            events::excess_swept(&env, &to, excess);
        }
        Ok(excess)
    }

    /// Admin-only: replace this contract's Wasm, keeping its address and storage.
    /// Allowed while paused so a fix can ship during an incident.
    pub fn upgrade(env: Env, new_wasm_hash: BytesN<32>) -> Result<(), EscrowError> {
        storage::admin(&env)?.require_auth();
        common::extend_instance_ttl(&env);
        common::upgrade(&env, soroban_sdk::symbol_short!("escrow"), new_wasm_hash);
        Ok(())
    }

    /// Admin-only: migration hook to call once after `upgrade`.
    pub fn migrate(env: Env) -> Result<bool, EscrowError> {
        storage::admin(&env)?.require_auth();
        common::extend_instance_ttl(&env);
        Ok(common::migrate(&env))
    }

    /// The storage version last recorded by `migrate`.
    pub fn get_version(env: Env) -> u32 {
        common::version(&env)
    }
}
