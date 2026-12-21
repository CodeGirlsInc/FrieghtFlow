//! Optional reporting of finished shipments to the reputation contract (#2030).

use soroban_sdk::{contractclient, contracttype, Address, Env};

use crate::types::DataKey;

/// Mirrors `reputation::Outcome`; variants are encoded by name.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum ReputationOutcome {
    OnTime,
    Late,
    Success,
    Cancelled,
}

#[contractclient(name = "ReputationClient")]
pub trait ReputationInterface {
    fn update_stats(
        env: Env,
        caller: Address,
        user: Address,
        shipment_id: u64,
        outcome: ReputationOutcome,
    );
}

/// Report a finished shipment for both parties, when a contract is linked.
///
/// | Ending | Carrier | Shipper |
/// |---|---|---|
/// | completed | `OnTime` | `Success` |
/// | cancelled by a dispute | not reported | `Cancelled` |
///
/// `Late` is never sent: a shipment records no delivery deadline to judge it by.
///
/// Failures are ignored on purpose. A party without a reputation profile, or a
/// paused reputation contract, must not block delivery or dispute resolution.
pub fn report(
    env: &Env,
    shipment_id: u64,
    shipper: &Address,
    carrier: Option<&Address>,
    completed: bool,
) {
    let Some(contract) = env
        .storage()
        .instance()
        .get::<_, Address>(&DataKey::ReputationContract)
    else {
        return;
    };
    let client = ReputationClient::new(env, &contract);
    let caller = env.current_contract_address();

    if completed {
        if let Some(carrier) = carrier {
            let _ = client.try_update_stats(
                &caller,
                carrier,
                &shipment_id,
                &ReputationOutcome::OnTime,
            );
        }
    }
    let outcome = if completed {
        ReputationOutcome::Success
    } else {
        ReputationOutcome::Cancelled
    };
    let _ = client.try_update_stats(&caller, shipper, &shipment_id, &outcome);
}
