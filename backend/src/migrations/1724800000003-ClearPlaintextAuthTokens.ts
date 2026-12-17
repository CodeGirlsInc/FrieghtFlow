import { MigrationInterface, QueryRunner } from 'typeorm';

export class ClearPlaintextAuthTokens1724800000003
  implements MigrationInterface
{
  name = 'ClearPlaintextAuthTokens1724800000003';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Outstanding tokens were stored in plaintext; they can no longer match a
    // SHA-256 lookup, so invalidate them. Users can request new ones.
    await queryRunner.query(`
      UPDATE "users"
      SET "verification_token" = NULL,
          "verification_token_expiry" = NULL,
          "reset_password_token" = NULL,
          "reset_password_expiry" = NULL
    `);
  }

  public async down(): Promise<void> {
    // Irreversible: cleared tokens cannot be restored.
  }
}
