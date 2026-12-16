import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddOnChainShipmentIdSequence1724800000000
  implements MigrationInterface
{
  name = 'AddOnChainShipmentIdSequence1724800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE SEQUENCE IF NOT EXISTS "payments_on_chain_shipment_id_seq"`,
    );
    // Seed from the current MAX so new ids never collide with existing rows.
    await queryRunner.query(`
      SELECT setval(
        'payments_on_chain_shipment_id_seq',
        COALESCE((SELECT MAX("on_chain_shipment_id") FROM "payments"), 0) + 1,
        false
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP SEQUENCE IF EXISTS "payments_on_chain_shipment_id_seq"`,
    );
  }
}
