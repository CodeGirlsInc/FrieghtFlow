import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddRefreshSessions1724800000004 implements MigrationInterface {
  name = 'AddRefreshSessions1724800000004';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "refresh_sessions" (
        "id"           UUID         NOT NULL DEFAULT uuid_generate_v4(),
        "user_id"      UUID         NOT NULL,
        "token_hash"   VARCHAR(64)  NOT NULL,
        "user_agent"   VARCHAR(255),
        "created_at"   TIMESTAMPTZ  NOT NULL DEFAULT now(),
        "last_used_at" TIMESTAMPTZ  NOT NULL DEFAULT now(),
        "revoked_at"   TIMESTAMPTZ,
        CONSTRAINT "PK_refresh_sessions_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_refresh_sessions_user" FOREIGN KEY ("user_id")
          REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_refresh_sessions_token_hash" ON "refresh_sessions" ("token_hash")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_refresh_sessions_user_id" ON "refresh_sessions" ("user_id")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "refresh_sessions"`);
  }
}
