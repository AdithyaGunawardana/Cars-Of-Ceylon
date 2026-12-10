# Sprint 1 Checklist

> **Status note (2026-12-03):** ticked items are backed by the code or tests cited in brackets. Items left open need a running database (seed) and were not run in this docs pass.

## Scope

- Public vehicle list with filters
- Vehicle detail page with timeline and photo section
- Authenticated create vehicle flow
- Initial migration and seed workflow

## API Acceptance

- [x] `GET /api/vehicles` returns public records and supports search filters _(web/src/app/api/vehicles/discovery-flow.test.ts, web/tests/integration/discovery.integration.test.ts)_
- [x] `GET /api/vehicles/:id` returns vehicle with events and photos _(web/src/app/api/vehicles/[id]/route.test.ts, web/tests/integration/vehicles.integration.test.ts)_
- [x] `POST /api/vehicles` requires authentication _(vehicles.integration.test.ts line 33 expects 401)_
- [x] `POST /api/vehicles` rejects invalid input with 400 _(web/src/app/api/vehicles/route.test.ts)_
- [x] Duplicate unique identifier or license plate is blocked _(vehicles.integration.test.ts lines 38-39 expect 409)_

## Web Acceptance

- [x] `/vehicles` lists vehicles and allows filtering _(web/src/app/vehicles/(list)/page.tsx)_
- [x] `/vehicles/[id]` displays metadata, timeline, and photos _(web/src/app/vehicles/[id]/page.tsx; placeholders were replaced by real thumbnails and a lightbox in P1)_
- [x] `/vehicles/new` is gated for signed-in users _(web/src/app/vehicles/new/page.tsx redirects to /login)_
- [x] Successful create redirects to detail page _(web/tests/e2e/journey.spec.ts)_
- [x] Validation and duplicate errors show user-friendly messages _(web/src/app/vehicles/new/page.tsx `error=validation|duplicate`)_

## Data and Tooling Acceptance

- [x] Initial migration exists in `web/prisma/migrations/202603280001_init/migration.sql`
- [x] Seed script creates or updates admin user _(web/prisma/seed.ts `prisma.user.upsert`; production needs `SEED_ADMIN_PASSWORD`)_
- [x] Seed script inserts sample vehicles _(web/prisma/seed.ts `prisma.vehicle.upsert` loop)_
- [ ] `npm run prisma:seed` executes successfully _(open: run attempted 2026-12-04 against cars_of_ceylon_test (localhost:5433) with throwaway SEED_ADMIN_* values; failed with ECONNREFUSED at prisma/seed.ts:27 because the Docker daemon / coc_db was not running. Re-run when the database is up)_

## Verification Commands

```bash
cd web
npm run prisma:generate
npm run lint
npm run build
```

## Notes

- Docker is recommended for local app + PostgreSQL startup.
- If Docker is unavailable, use a local PostgreSQL instance and set `DATABASE_URL` in `.env`.
