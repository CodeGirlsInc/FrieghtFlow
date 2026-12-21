use document::{DocumentContract, DocumentContractClient, DocumentType, HashAlgorithm};
use escrow::{EscrowContract, EscrowContractClient, EscrowError, EscrowStatus};
use identity::{IdentityContract, IdentityContractClient};
use reputation::{ReputationContract, ReputationContractClient, UserType};
use shipment::{ShipmentContract, ShipmentContractClient, ShipmentError, ShipmentStatus};
use soroban_sdk::{
    testutils::{Address as _, BytesN as _, Ledger as _},
    token::{Client as TokenClient, StellarAssetClient},
    Address, Bytes, BytesN, Env, String,
};

const PRICE: i128 = 5_000_000_000;

struct Contracts {
    env: Env,
    admin: Address,
    shipper: Address,
    carrier: Address,
    token: Address,
    shipment: ShipmentContractClient<'static>,
    escrow: EscrowContractClient<'static>,
    document: DocumentContractClient<'static>,
    identity: IdentityContractClient<'static>,
    reputation: ReputationContractClient<'static>,
}

impl Contracts {
    fn new() -> Self {
        let env = Env::default();
        env.mock_all_auths();
        let admin = Address::generate(&env);
        let shipper = Address::generate(&env);
        let carrier = Address::generate(&env);
        let token = env
            .register_stellar_asset_contract_v2(admin.clone())
            .address();

        let shipment_id = env.register(ShipmentContract {}, ());
        let shipment = ShipmentContractClient::new(&env, &shipment_id);
        shipment.initialize(&admin);

        let escrow_id = env.register(EscrowContract {}, ());
        let escrow = EscrowContractClient::new(&env, &escrow_id);
        escrow.initialize(&admin, &token);
        escrow.set_shipment_contract(&shipment_id);

        let document_id = env.register(DocumentContract {}, ());
        let document = DocumentContractClient::new(&env, &document_id);
        document.initialize(&admin, &shipment_id);

        let identity_id = env.register(IdentityContract {}, ());
        let identity = IdentityContractClient::new(&env, &identity_id);
        identity.initialize(&admin);

        let reputation_id = env.register(ReputationContract {}, ());
        let reputation = ReputationContractClient::new(&env, &reputation_id);
        reputation.initialize(&admin, &shipment_id);

        StellarAssetClient::new(&env, &token).mint(&shipper, &(PRICE * 3));
        StellarAssetClient::new(&env, &token).mint(&carrier, &PRICE);

        Self {
            env,
            admin,
            shipper,
            carrier,
            token,
            shipment,
            escrow,
            document,
            identity,
            reputation,
        }
    }

    fn create_shipment(&self) -> u64 {
        self.shipment.create_shipment(
            &self.shipper,
            &String::from_str(&self.env, "Nairobi"),
            &String::from_str(&self.env, "Mombasa"),
            &String::from_str(&self.env, "Freight"),
            &120,
            &PRICE,
            &None,
        )
    }

    fn fund(&self, shipper: &Address, shipment_id: u64) {
        TokenClient::new(&self.env, &self.token).approve(
            shipper,
            &self.escrow.address,
            &PRICE,
            &(self.env.ledger().sequence() + 1000),
        );
        self.escrow
            .fund_escrow(shipper, &self.carrier, &shipment_id, &PRICE);
    }
}

#[test]
fn happy_path_registers_all_contracts_and_completes_shipment() {
    let c = Contracts::new();
    let shipment_id = c.create_shipment();
    c.shipment.accept_shipment(&c.carrier, &shipment_id);

    c.fund(&c.shipper, shipment_id);
    c.shipment.mark_in_transit(&c.carrier, &shipment_id);
    c.shipment.mark_delivered(&c.carrier, &shipment_id);
    c.shipment.confirm_delivery(&c.shipper, &shipment_id);
    assert_eq!(
        c.shipment.get_shipment(&shipment_id).status,
        ShipmentStatus::Completed
    );
    c.escrow.release_payment(&shipment_id);
    assert_eq!(
        c.escrow.get_escrow(&shipment_id).status,
        EscrowStatus::Released
    );

    c.identity
        .register_identity(&BytesN::random(&c.env), &c.shipper);
    c.reputation.register_user(&c.shipper, &UserType::Shipper);
    c.reputation.register_user(&c.carrier, &UserType::Carrier);
    let doc_id = c.document.register_document(
        &c.shipper,
        &shipment_id,
        &DocumentType::ProofOfDelivery,
        &BytesN::random(&c.env),
        &HashAlgorithm::Sha256,
        &Bytes::from_slice(&c.env, b"QmYwAPJzv5CZsnA625s3Xf2nemtYgPpHdWEz79ojWnPbdG"),
    );
    c.document.verify_document(&c.admin, &doc_id);
    c.reputation
        .submit_rating(&c.shipper, &shipment_id, &c.carrier, &5);

    assert_eq!(
        TokenClient::new(&c.env, &c.token).balance(&c.carrier),
        PRICE * 2
    );
    assert_eq!(c.reputation.get_reputation(&c.carrier).rating_count, 1);
    assert!(c.document.get_document(&doc_id).is_verified);
}

#[test]
fn linked_escrow_rejects_a_third_party_funder() {
    let c = Contracts::new();
    let shipment_id = c.create_shipment();
    c.shipment.accept_shipment(&c.carrier, &shipment_id);

    let stranger = Address::generate(&c.env);
    StellarAssetClient::new(&c.env, &c.token).mint(&stranger, &PRICE);
    TokenClient::new(&c.env, &c.token).approve(
        &stranger,
        &c.escrow.address,
        &PRICE,
        &(c.env.ledger().sequence() + 1000),
    );
    let result = c
        .escrow
        .try_fund_escrow(&stranger, &c.carrier, &shipment_id, &PRICE);

    assert_eq!(result, Err(Ok(EscrowError::ShipperMismatch)));
    assert_eq!(TokenClient::new(&c.env, &c.token).balance(&stranger), PRICE);
    assert_eq!(
        c.escrow.try_get_escrow(&shipment_id),
        Err(Ok(EscrowError::NotFound))
    );
}

#[test]
fn dispute_path_resolves_back_to_shipper_across_contracts() {
    let c = Contracts::new();
    let shipment_id = c.create_shipment();
    c.shipment.accept_shipment(&c.carrier, &shipment_id);
    c.fund(&c.shipper, shipment_id);

    c.shipment.mark_in_transit(&c.carrier, &shipment_id);
    c.shipment.raise_dispute(&c.shipper, &shipment_id, &None);
    c.escrow.raise_dispute(&c.shipper, &shipment_id);

    c.shipment.resolve_dispute(&shipment_id, &false);
    c.escrow.resolve_dispute(&shipment_id, &false);

    assert_eq!(
        c.shipment.get_shipment(&shipment_id).status,
        ShipmentStatus::Cancelled
    );
    assert_eq!(
        c.escrow.get_escrow(&shipment_id).status,
        EscrowStatus::Refunded
    );
    assert_eq!(
        TokenClient::new(&c.env, &c.token).balance(&c.shipper),
        PRICE * 3
    );
}

#[test]
fn cancellation_path_retains_the_configured_fee_and_refunds_the_remainder() {
    let c = Contracts::new();
    let shipment_id = c.create_shipment();
    c.shipment.accept_shipment(&c.carrier, &shipment_id);
    c.fund(&c.shipper, shipment_id);

    c.shipment.cancel_shipment(&c.shipper, &shipment_id);
    let fee = PRICE / 10;
    c.escrow.refund_payment_with_fee(&shipment_id, &fee);

    let token = TokenClient::new(&c.env, &c.token);
    assert_eq!(token.balance(&c.shipper), PRICE * 2 + PRICE - fee);
    assert_eq!(token.balance(&c.admin), fee);
    assert_eq!(
        c.escrow.get_escrow(&shipment_id).status,
        EscrowStatus::Refunded
    );
}

#[test]
fn accept_requires_a_verified_identity_only_when_linked() {
    let c = Contracts::new();
    let unlinked = c.create_shipment();
    c.shipment.accept_shipment(&c.carrier, &unlinked);

    c.shipment
        .set_identity_contract(&c.admin, &Some(c.identity.address.clone()));
    let linked = c.create_shipment();
    assert_eq!(
        c.shipment.try_accept_shipment(&c.carrier, &linked),
        Err(Ok(ShipmentError::CarrierIdentityNotRegistered))
    );

    let hash = BytesN::random(&c.env);
    c.identity.register_identity(&hash, &c.carrier);
    // Self-registration is not enough; the platform has to attest it (#2037).
    assert_eq!(
        c.shipment.try_accept_shipment(&c.carrier, &linked),
        Err(Ok(ShipmentError::CarrierIdentityNotRegistered))
    );
    c.identity.attest_identity(&c.admin, &c.carrier, &hash);
    c.shipment.accept_shipment(&c.carrier, &linked);
}

#[test]
fn withdrawn_shipment_is_listed_as_open_again() {
    let c = Contracts::new();
    let first = c.create_shipment();
    let second = c.create_shipment();
    c.shipment.accept_shipment(&c.carrier, &first);
    assert_eq!(
        c.shipment.get_open_shipments(&0, &u32::MAX),
        soroban_sdk::vec![&c.env, second]
    );

    c.shipment.withdraw_acceptance(&c.carrier, &first);
    assert_eq!(
        c.shipment.get_open_shipments(&0, &u32::MAX),
        soroban_sdk::vec![&c.env, second, first]
    );
    assert!(c
        .shipment
        .get_shipments_by_carrier(&c.carrier, &0, &10)
        .is_empty());
}

#[test]
fn pickup_requires_funded_escrow_when_linked() {
    let c = Contracts::new();
    c.shipment
        .set_escrow_contract(&c.admin, &Some(c.escrow.address.clone()));
    let id = c.create_shipment();
    c.shipment.accept_shipment(&c.carrier, &id);

    assert_eq!(
        c.shipment.try_mark_in_transit(&c.carrier, &id),
        Err(Ok(ShipmentError::EscrowNotFunded))
    );
    c.fund(&c.shipper, id);
    c.shipment.mark_in_transit(&c.carrier, &id);
}

#[test]
fn completion_and_dispute_report_stats_when_linked() {
    let c = Contracts::new();
    c.shipment
        .set_reputation_contract(&c.admin, &Some(c.reputation.address.clone()));
    c.reputation.register_user(&c.shipper, &UserType::Shipper);
    c.reputation.register_user(&c.carrier, &UserType::Carrier);

    let done = c.create_shipment();
    c.shipment.accept_shipment(&c.carrier, &done);
    c.shipment.mark_in_transit(&c.carrier, &done);
    c.shipment.mark_delivered(&c.carrier, &done);
    c.shipment.confirm_delivery(&c.shipper, &done);

    let disputed = c.create_shipment();
    c.shipment.accept_shipment(&c.carrier, &disputed);
    c.shipment.mark_in_transit(&c.carrier, &disputed);
    c.shipment.raise_dispute(&c.shipper, &disputed, &None);
    c.shipment.resolve_dispute(&disputed, &false);

    let carrier = c.reputation.get_reputation(&c.carrier);
    assert_eq!((carrier.total_completed, carrier.on_time_count), (1, 1));
    let shipper = c.reputation.get_reputation(&c.shipper);
    assert_eq!((shipper.success_count, shipper.cancel_count), (1, 1));
}

#[test]
fn unregistered_parties_do_not_block_completion() {
    let c = Contracts::new();
    c.shipment
        .set_reputation_contract(&c.admin, &Some(c.reputation.address.clone()));
    let id = c.create_shipment();
    c.shipment.accept_shipment(&c.carrier, &id);
    c.shipment.mark_in_transit(&c.carrier, &id);
    c.shipment.mark_delivered(&c.carrier, &id);
    c.shipment.confirm_delivery(&c.shipper, &id);
    assert_eq!(
        c.shipment.get_shipment(&id).status,
        ShipmentStatus::Completed
    );
}

#[test]
fn shipments_expire_only_after_their_deadline() {
    let c = Contracts::new();
    let deadline = c.env.ledger().timestamp() + 100;
    let post = |expires_at: Option<u64>| {
        c.shipment.create_shipment(
            &c.shipper,
            &String::from_str(&c.env, "Nairobi"),
            &String::from_str(&c.env, "Mombasa"),
            &String::from_str(&c.env, "Freight"),
            &120,
            &PRICE,
            &expires_at,
        )
    };
    let open = post(Some(deadline));
    let accepted = post(Some(deadline));
    let no_expiry = post(None);
    c.shipment.accept_shipment(&c.carrier, &accepted);

    assert_eq!(
        c.shipment.try_expire_shipment(&open),
        Err(Ok(ShipmentError::NotExpired))
    );
    c.env.ledger().set_timestamp(deadline);
    c.shipment.expire_shipment(&open);
    c.shipment.expire_shipment(&accepted);
    assert_eq!(
        c.shipment.try_expire_shipment(&no_expiry),
        Err(Ok(ShipmentError::NotExpired))
    );

    let expired = c.shipment.get_shipment(&accepted);
    assert_eq!(expired.status, ShipmentStatus::Cancelled);
    assert_eq!(expired.carrier, None);
    assert_eq!(
        c.shipment.get_open_shipments(&0, &10),
        soroban_sdk::vec![&c.env, no_expiry]
    );
}
