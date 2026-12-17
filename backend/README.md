# FreightFlow backend

NestJS API with PostgreSQL (TypeORM) and optional Soroban (Stellar) escrow.

## Setup

1. Node 20 and PostgreSQL 14+.
2. `npm ci`
3. `cp .env.example .env` and fill in the values below.
4. `npm run migration:run`
5. `npm run start:dev` (API on `PORT`, Swagger at `/docs` outside production)

## Environment variables

Source of truth: `src/config/app-config.validation.ts`.

| Variable | Required | Default |
| --- | --- | --- |
| DATABASE_HOST, DATABASE_NAME, DATABASE_USERNAME, DATABASE_PASSWORD | yes | - |
| DATABASE_PORT | no | 5432 |
| PORT | no | 6006 |
| FRONTEND_URL | no | http://localhost:3000 |
| JWT_SECRET, JWT_REFRESH_SECRET (32+ chars, must differ) | yes | - |
| JWT_EXPIRES_IN / JWT_REFRESH_EXPIRES_IN | no | 15m / 7d |
| MAIL_HOST, MAIL_USER, MAIL_PASS | yes | - |
| MAIL_PORT / MAIL_FROM | no | 2525 / noreply@freightflow.io |
| UPLOAD_DIR | no | ./uploads |
| SOROBAN_ENABLED | no | false |
| SOROBAN_RPC_URL, STELLAR_NETWORK_PASSPHRASE, ESCROW_CONTRACT_ADDRESS, TOKEN_CONTRACT_ADDRESS, PLATFORM_ADMIN_SECRET | when Soroban is on | - |
| ALLOW_TEST_SIGNING | no (never in production) | false |

## Migrations

- Run: `npm run migration:run`
- Revert last: `npm run migration:revert`
- Generate from entity changes: `npm run migration:generate -- src/migrations/<Name>`

## Soroban

Without Soroban: leave `SOROBAN_ENABLED=false`; escrow calls are skipped.
With Soroban testnet: set `SOROBAN_ENABLED=true`,
`SOROBAN_RPC_URL=https://soroban-testnet.stellar.org`,
`STELLAR_NETWORK_PASSPHRASE="Test SDF Network ; September 2015"`, and the
deployed escrow and token contract addresses plus the admin secret.

## Tests

`npm test` (unit), `npm run test:e2e` (e2e, needs a database).
