# FreightFlow frontend

Next.js (App Router) and React client for the FreightFlow API.

## Setup

Requires Node 20 and a running backend (see `../backend`).

```bash
npm ci
cp .env.example .env.local
npm run dev
```

The app runs on http://localhost:3000. Variables are documented in `.env.example`.

## Scripts

| Script | Purpose |
|---|---|
| `npm run dev` | Development server (Turbopack) |
| `npm run build` / `npm start` | Production build and server |
| `npm run lint` | ESLint |
| `npm test` | Jest unit tests (`test:watch`, `test:coverage`) |
| `npm run e2e:install` | Install the Playwright browser |
| `npm run e2e` | End-to-end tests |

## End-to-end tests

Start the backend and `npm run dev`, create a shipper and a carrier account, and
export the `E2E_*` variables from `.env.example` in your shell. Playwright does
not read `.env.local`.

## Layout

| Folder | Contents |
|---|---|
| `app/` | Routes |
| `components/` | UI and feature components |
| `lib/` | API clients and helpers |
| `hooks/`, `stores/`, `providers/` | State and shared behaviour |
| `types/` | Shared TypeScript types |
| `e2e/` | Playwright tests |
