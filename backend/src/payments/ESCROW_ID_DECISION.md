# Escrow ids and the shipment contract

Decision: the backend does NOT create or accept shipments on the shipment
contract. Each payment gets its own `on_chain_shipment_id`, drawn from the
Postgres sequence `payments_on_chain_shipment_id_seq`, and that id is used only
by the escrow contract.

Consequently the escrow contract's shipment-contract link must stay unset in
every environment. If it is configured, `fund_escrow` calls
`validate_against_shipment` with an id that does not exist (or belongs to a
different shipment) on the shipment contract, and funding fails.

Adopting on-chain shipments later requires mirroring create/accept on the
shipment contract and using its returned id as the escrow id.
