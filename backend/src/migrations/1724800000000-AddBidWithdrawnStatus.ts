import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddBidWithdrawnStatus1724800000000 implements MigrationInterface {
  name = 'AddBidWithdrawnStatus1724800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TYPE "public"."bid_status_enum" ADD VALUE IF NOT EXISTS 'WITHDRAWN'`,
    );
  }

  public async down(): Promise<void> {
    // Postgres cannot drop an enum value; intentionally a no-op.
  }
}
