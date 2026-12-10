# Cars-Of-Ceylon

A web-based car archive for Sri Lankan automobiles, focused on preserving vehicle history, albums, and community contributions.

## Product Direction

- Web-first development for speed, SEO, and product stability
- Mobile app developed in parallel using the same backend contracts
- Single backend and shared domain model for both clients

## Execution Model

Each cross-platform feature should follow this order:

1. API contract (request, response, validation, permissions)
2. Web implementation
3. Mobile implementation
4. Shared verification across web and mobile

This prevents API drift and keeps behavior consistent across platforms.

## Stack

| Part | Stack | Where |
| --- | --- | --- |
| Web + API | Next.js 16 (App Router, TypeScript), Tailwind CSS, Auth.js (next-auth), Prisma 7, PostgreSQL, zod | `web/` |
| Photo storage | S3-compatible, presigned PUT uploads (SeaweedFS locally via Docker) | `docker-compose.yml` |
| Mobile | Expo SDK 58, React Native, Expo Router, TypeScript | `mobile/` |
| Runtime | Node 26 (`.nvmrc`) | |

Mobile signs in with server-issued tokens (`/api/mobile/auth/*`) and uses the same backend APIs as the web.

## Current Status

- Web P0-P3 done: security hardening, upload hardening, moderation, profiles, password reset and email verification, soft delete, search and discovery, SEO.
- Mobile P4 done: full feature parity with the web, including moderator tools.
- CI covers web (lint, unit, integration, E2E) and mobile (lint, typecheck, jest, Android bundle).
- Next: phone testing, UI redesign, P5 production deploy.

Details and remaining work: [docs/HANDOFF.md](docs/HANDOFF.md) and [docs/TODO.md](docs/TODO.md).

## Repository Layout

- `web/`: Next.js app and API routes (see [web/README.md](web/README.md))
- `mobile/`: Expo app (see `mobile/README.md`, added on branch `docs/mobile-readme`)
- `docs/`: handoff, TODO, API contracts, sprint checklists, mobile dev guide, deploy and backup guides
- `docker/`, `docker-compose.yml`, `docker-compose.prod.yml`: local services and production kit

## Quick Start

- Web: follow [web/README.md](web/README.md), or the short version below.
- Mobile: see `mobile/README.md` and [docs/MOBILE_DEV.md](docs/MOBILE_DEV.md) (running on a phone).

## Documentation

- [docs/API_CONTRACTS.md](docs/API_CONTRACTS.md): API routes, request and response contracts (replaces the route list that was here)
- [docs/HANDOFF.md](docs/HANDOFF.md), [docs/TODO.md](docs/TODO.md)
- [docs/MOBILE_DEV.md](docs/MOBILE_DEV.md), [docs/MOBILE_PARITY_CHECKLIST.md](docs/MOBILE_PARITY_CHECKLIST.md)
- [docs/DEPLOY_VPS.md](docs/DEPLOY_VPS.md), [docs/HOSTING_OPTIONS.md](docs/HOSTING_OPTIONS.md), [docs/BACKUPS.md](docs/BACKUPS.md)
- [docs/DESIGN.md](docs/DESIGN.md), sprint checklists `docs/sprint-1-checklist.md` to `docs/sprint-6-checklist.md`

## Run With Docker

1. Start containers from repository root:

```bash
docker compose up --build
```

1. In another shell, run the first migration inside app container:

```bash
docker compose exec web npx prisma migrate dev --name init
docker compose exec web npm run prisma:seed
```

1. Open:

- App: <http://localhost:3000>
- PostgreSQL: localhost:5432
- S3 API (SeaweedFS): <http://localhost:9000>
- SeaweedFS file browser: <http://localhost:9001>

## Local (Non-Docker) Run

From `web/`:

```bash
npm install
npm run prisma:generate
npm run prisma:migrate -- --name init
npm run prisma:seed
npm run dev
```

Set `DATABASE_URL` in `web/.env` to a reachable PostgreSQL instance.

For signed photo uploads, also configure in `web/.env`:

- `UPLOAD_S3_ENDPOINT`
- `UPLOAD_S3_REGION`
- `UPLOAD_S3_BUCKET`
- `UPLOAD_S3_ACCESS_KEY_ID`
- `UPLOAD_S3_SECRET_ACCESS_KEY`
- `UPLOAD_S3_PUBLIC_BASE_URL` (optional; defaults to endpoint-based URL)

When using Docker Compose in this repository, these upload variables are pre-wired to the local SeaweedFS S3 service (`s3`).

Upload constraints currently enforced server-side:

- Allowed image types: JPEG, PNG, WebP
- Maximum file size: 10 MB

## Shared Contract Modules

For cross-platform API stability, request/response contracts are centralized in:

- `web/src/lib/contracts/api-contracts.ts`
- `web/src/lib/contracts/vehicle-contracts.ts`
- `web/src/lib/contracts/photo-contracts.ts`
- `web/src/lib/contracts/user-contracts.ts`

Web route handlers and API tests should import these directly so mobile can reuse the same payload expectations.

## Security Hardening (P0)

- Report workflow is enforced server-side: `PENDING -> REVIEWING -> RESOLVED | REJECTED` (409 otherwise); `moderatedAt` is recorded.
- `POST /api/reports`: 5 reports / 15 min per user (429 + `Retry-After`), one open report per user per vehicle, private vehicles are 404 to non-viewers.
- `POST /api/auth/register` is limited to 10 / hour / IP; credential login is limited per email+IP and per IP. Limiter is in-memory (per instance) — move to Redis before scaling out.
- Emails are normalized to lowercase. Emails are only returned to the account owner and admins.
- Photo uploads: storage key = `vehicles/{vehicleId}/{userId}/{ts}-{uuid}.{ext}` (extension from validated MIME type). The presigned PUT signs `Content-Length` and `Content-Type`. Finalize checks key ownership, `HeadObject` size/type, and rejects replays (unique `storageKey`).
- Moderators/admins can view private vehicles (API and pages).
- `src/proxy.ts` blocks cross-origin state-changing `/api/*` requests that carry a mismatching `Origin`. Security headers are set in `next.config.ts`.
- Seed: `SEED_ADMIN_PASSWORD` is required in production; re-running the seed no longer resets the admin password.
- Deploy: apply migration `20261113000001_p0_hardening` (`prisma migrate deploy`). It lowercases existing emails — resolve case-duplicate accounts first.
- Windows note: run `npm test` from a path with an uppercase drive letter (`D:\...`); a lowercase `d:` cwd duplicates the vitest module instance and every suite fails with `Cannot read properties of undefined (reading 'config')`.

## Local Infra Quickstart (Windows-friendly)

Run Postgres + S3 storage (SeaweedFS) in Docker and the app on the host:

```bash
docker compose up -d db s3
cd web
npx prisma migrate deploy      # NOT `migrate dev --name init` — migrations already exist
npm run prisma:seed
npm run dev
```

If a native PostgreSQL already uses port 5432, create a root `.env` with `DB_PORT=5433` and use `...@localhost:5433/...` in `web/.env`.

## Testing

From `web/` (Docker `db` + `s3` must be running for the last two):

| Command | What it covers |
|---|---|
| `npm run lint` / `npx tsc --noEmit` | Static checks |
| `npm test` | Unit/contract tests with mocked Prisma (no services needed) |
| `npm run test:integration` | Route handlers against real Postgres + S3 (SeaweedFS; dedicated `cars_of_ceylon_test` DB and bucket, created automatically) |
| `npm run test:e2e` | Playwright browser tests against a production build on port 3100 (first run: `npx playwright install chromium`) |

CI (`.github/workflows/web-ci.yml`) runs all of them. Set `INTEGRATION_DATABASE_URL` / `INTEGRATION_S3_ENDPOINT` to point the integration/E2E suites at other services.
