import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddHistoryAndAddressIndexes1724800000000
  implements MigrationInterface
{
  name = 'AddHistoryAndAddressIndexes1724800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_shipment_status_history_shipment_id"
        ON "shipment_status_history" ("shipment_id")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_addresses_user_id"
        ON "addresses" ("user_id")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_addresses_user_id"`);
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_shipment_status_history_shipment_id"`,
    );
  }
}
