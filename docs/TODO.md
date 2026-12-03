# Cars of Ceylon - Completion TODO

Source of truth for remaining work. Derived from the 2026-11-13 repo audit. Update as items land.

## P0 - Security and correctness (DONE)
- [x] Upgrade Next, next-auth, zod; `npm audit --omit=dev` clean (8 dev-only findings remain in vite/esbuild/minimatch)
- [x] Photo finalize: key bound to vehicle+user, HeadObject size/type check, replay protection (unique `storageKey`)
- [x] Upload: extension from MIME, signed `Content-Length` + `Content-Type`
- [x] Emails hidden except for the account owner and admins
- [x] Rate limits: reports (5/15min), register (10/h/IP), login (per email+IP, per IP)
- [x] Lowercase emails (+ migration)
- [x] Report workflow `PENDING -> REVIEWING -> RESOLVED|REJECTED`, `moderatedAt`, no duplicate open reports, private-vehicle rules
- [x] Moderators/admins can view private vehicles
- [x] Security headers + cross-origin mutation guard (`src/proxy.ts`)
- [x] Seed: no default password in production, no admin password reset
- [x] Event `sourceUrl` restricted to http(s) (blocks `javascript:` links)

## P1 - Close gaps from earlier sprints (DONE, verified in a real browser during P2)
- [x] Real photo thumbnails + lightbox in the web album
- [x] Web timeline edit/delete UI, ordered by `occurredAt`
- [x] Web upload: staged status, progress bar, cancel, retry
- [x] Photo endpoints: `PATCH` caption, `DELETE` (also removes the stored object)
- [x] `/vehicles` pagination using the shared query schema (`lib/vehicle-queries.ts`)
- [x] `role` in the session/JWT; layout no longer queries the DB per request; mobile Reports screen is role-aware
- [x] Sprint checklists and `API_CONTRACTS.md` corrected
- [x] Fixed: timeline form sent `datetime-local` values the API rejected (now ISO)

## P2 - Refactor and test properly (DONE)
- [x] Shared authz guards (`lib/api-auth.ts`: `requireSession`, `resolveModerator`, `resolveVehicleManager`) used by every protected route
- [x] Shared data access: `getVehicleDetail`, `listPublicVehicles`, `listReports` used by both API routes and pages
- [x] Strict response schemas (`lib/contracts/response-schemas.ts`) validated against real responses in integration tests
- [x] Integration tests against real Postgres + MinIO (`npm run test:integration`, dedicated `cars_of_ceylon_test` DB and `cars-of-ceylon-test` bucket)
- [x] Playwright browser E2E (`npm run test:e2e`): register -> create vehicle -> timeline -> upload photo -> lightbox -> report -> moderate, plus HTTP-level security checks
- [x] CI runs lint, tsc, unit, build, integration and E2E (`.github/workflows/web-ci.yml`)
- [x] The ad-hoc live-stack script is superseded by the integration + E2E suites
- Bugs the new tests found and fixed: duplicate vehicle create returned 500 (now 409); nav stayed on "Sign In" after login; create-vehicle redirect was swallowed by a try/catch; report form hung after submit (`event.currentTarget` read after `await`)

## P3 - Features needed to call it complete (DONE in code and verified locally; real-service checks below)
- [x] Profile editing (name, bio, avatar upload or link), account settings, change password
- [x] Password reset (emailed single-use hashed token, 1h, rate limited, no account enumeration, signs out older sessions) and email verification (24h token, confirm is a POST so scanners cannot burn it)
- [x] Vehicle soft delete + restore (`/account/vehicles`), moderation audit log (`/moderation/log`), orphaned S3 object cleanup (photos and avatars) and 30-day purge (`npm run storage:cleanup`)
- [x] Moderation actions: hide/unhide vehicle, photo, event (buttons in the UI); ban/unban user (immediate, DB-checked, blocks login)
- [x] Discovery: ranked full-text search (`q`, includes timeline text, partial words), sorting, year range, follow feed (`/feed`, `GET /api/feed`)
- [x] `attributes` JSON: validated schema (colour, fuel, transmission, body type, engine cc, odometer) used by the create/edit forms, detail page and list filters
- [x] SEO: `generateMetadata` for vehicles and profiles (non-public records are `noindex` and never described), `sitemap.xml`, `robots.txt`, Open Graph images (site and per vehicle); `error.tsx`, `not-found.tsx`, `loading.tsx` (list page only, see note)
- [x] S3/R2 CORS: `npm run storage:cors` builds and applies the rule (wildcards refused); documented in `web/README.md`
- [x] Real landing page with live statistics; one UI theme everywhere (moderation pages and forms migrated off zinc/amber)
- [x] Browser E2E for the new UI (`tests/e2e/moderation-discovery.spec.ts`)

Verified on 2026-11-17 against local stand-ins (all green):
- **Email over real SMTP** (Mailpit): registration sends the verification mail, confirm works once, forgot-password gives an identical answer for known and unknown addresses, the reset mail arrives, the token works once, the old password stops working and the new one signs in; `From` uses `MAIL_FROM` and links use `AUTH_URL`. 12/12 checks.
- **Bucket CORS** (SeaweedFS, which implements per-bucket CORS unlike MinIO): `npm run storage:cors` applies and reads back the rule; browser-style preflights pass from allowed origins and get 403 from others. This found a real bug, now fixed: the SDK's default checksum setting put an empty-body CRC32 into presigned PUT URLs, which AWS S3 / R2 reject (local MinIO ignores it). Regression test in `src/lib/storage.test.ts`.
- **Cleanup job** (`npm run storage:cleanup`, end to end): dry run changes nothing; `--apply` removes an abandoned upload and a vehicle soft-deleted 40 days ago (its photo object and row) while live data and a referenced avatar survive.

Still to do against real services (cannot be done without accounts, a domain and a host):
- [ ] **Email provider**: choose one (Brevo, Resend, SES, Mailgun, Postmark; Mailtrap for a staging inbox), verify the sending domain (SPF, DKIM, DMARC), set `SMTP_URL` + `MAIL_FROM`, and send a real registration and reset email to a real inbox (check it is not spam).
- [ ] **Real bucket** (S3 or Cloudflare R2): create it, set `UPLOAD_S3_*` including `UPLOAD_S3_PUBLIC_BASE_URL`, run `UPLOAD_CORS_ORIGINS=https://your-site npm run storage:cors`, then upload a vehicle photo and an avatar from the deployed site in a browser. If the provider rejects the `x-amz-*` header wildcard in the rule, set the CORS rule in its dashboard (origin, methods PUT/GET/HEAD, headers Content-Type, Content-Length).
- [ ] **Schedule** `npm run storage:cleanup -- --apply` daily where the app runs (cron, Task Scheduler or a platform cron job). Run it without `--apply` first and read the report. GitHub Actions cannot do this yet: scheduled workflows only run from the default branch (`main`).
- [ ] First deploy: `npx prisma migrate deploy` (migrations `20261114000001` and `20261114000002` are pending on any database created before P3), `AUTH_SECRET`, an `https` `AUTH_URL`, `SEED_ADMIN_EMAIL` + `SEED_ADMIN_PASSWORD`.

Design notes and known limits:
- `loading.tsx` exists only for the vehicle list (route group `vehicles/(list)`). A `loading.tsx` above a page that can call `notFound()` makes Next stream a 200 first, which turns missing or hidden vehicles into soft 404s.
- Email verification does not gate any feature yet (existing accounts are unverified); the account page shows a notice and a resend button.
- Changing your password while signed in signs out your other web sessions and revokes every mobile refresh-token family, like a password reset; the caller keeps working (the browser re-signs in with the new password, the app is handed a fresh token pair). Sessions started in the same second as the change are not signed out.
- A soft-deleted vehicle keeps its unique identifier and plate until purged, so re-adding the same plate gives 409 for up to 30 days.
- Full-text search is backed by GIN indexes (tsvector expressions plus `pg_trgm` for ILIKE, migration `search_gin_indexes`); on 50k vehicles / 100k events a rare-term search dropped from ~1.2 s (seq scan) to ~14 ms. Matching is now per field group (vehicle fields or a single event), so a multi-word query whose words sit in different events or split between vehicle and events no longer matches. Common terms that match most rows still scan; add a materialized document/cap if that becomes a problem.

## P4 - Mobile
- [x] Upgrade to Expo SDK 58 (RN 0.88, React 19.3, TS 6), tsconfig extends `expo/tsconfig.base`, ESLint 9 flat config (`eslint-config-expo`), `typecheck` script; verified with `expo-doctor` (20/20), `expo install --check`, and real Android + iOS Metro bundles. Three moderate audit findings remain in Expo build tooling (`@expo/fingerprint` / `minimatch`, no non-breaking fix; they do not ship in the app)
  - **Expo Go caveat:** Expo Go supports exactly one SDK. SDK 58 shipped 2026-10-15 and its store release of Expo Go was announced as "within a few weeks"; confirm the Expo Go on your phone supports SDK 58 (it shows the supported SDK on its home screen), otherwise use a development build (`expo-dev-client` + EAS Build)
- [x] Split `App.tsx` into Expo Router screens (`src/app`: sign-in, tabs, vehicle, user; auth via `Stack.Protected`; deep links `carsceylon://vehicles/<id>`, `carsceylon://users/<id>`)
- [x] Token sign-in: `/api/mobile/auth/login|refresh|logout`, 15-min access JWT + single-use rotating refresh tokens (family revocation on replay, 180-day device cap), Bearer accepted by `getAuthSession`; the app keeps the refresh token in `expo-secure-store`
- [x] Mobile feature parity: create/edit vehicle with attributes, search + filters + sort, timeline with event types and source links, photo caption edit/delete, follow feed, account settings (profile, avatar, password, email verification), deleted-vehicle restore, forgot password, moderator tools (hide/unhide, suspend users, audit log), configurable/auto-detected API URL
- [x] Mobile tests (jest-expo: 61 tests) + `mobile-quality` CI job (lint, typecheck, jest, Android bundle) + EAS profiles (`mobile/eas.json`); guide in `docs/MOBILE_DEV.md`
- [x] `mobile-quality` is a required check on the `main` and `development` rulesets (added 2026-11-17)
- [x] Phone-test fixes (S23): API field errors shown by name and rule, sign-in/forgot-password card width, Me tab links to Account settings and Deleted vehicles, keyboard no longer covers form fields (UI redesign still pending)
- [ ] Try the app on a physical phone (Samsung S23) and note anything to improve; EAS builds need an Expo account (`eas login`) and, once a host exists, the real API URL in `eas.json`
  - 2026-12-02 USB test (sign-in, browse, create/edit): works. Findings: vague validation errors on register, no way to reach account settings or deleted vehicles, keyboard covers bottom of forms, sign-in card clipped. Fixes exist on local branch `fix/mobile-phone-test-fixes` (not pushed; see the Late-Shift section). Still to test: photos (port 9000 is taken on the phone, `adb reverse` fails), admin and moderation, the fixes themselves.

## P5 - Production
- [ ] **Decide the hosting target and buy a domain first** (needed by email DNS records, the bucket's public URL and CORS origin, and `AUTH_URL`). The Dockerfile, rate-limit store, secrets and CSP choices all depend on the host. Candidates: a PaaS with managed Postgres (Railway, Render, Fly.io), Vercel plus a managed Postgres, or a VPS with Docker Compose.
- [ ] **Stand up a free-tier staging deploy early** (before the rest of P5) to catch host-specific problems, and use it for the real-service checks listed under P3.
- [x] Make `storage:cleanup` runnable in the production image (bundled to `scripts/storage-cleanup.cjs` with esbuild at build time; run `node scripts/storage-cleanup.cjs [--apply]` in the image, see `web/README.md`)
- [x] Replace the frozen Bitnami legacy MinIO image used for local dev and CI (the upstream project is archived) with a maintained S3-compatible server. *(SeaweedFS `chrislusf/seaweedfs:4.54`, compose service `s3` on the same ports 9000/9001 and bucket `cars-of-ceylon`; config in `docker/seaweedfs/s3.json`; CI uses the same image.)*
- [x] Multi-stage production Dockerfile (`web/Dockerfile`, target `prod`: Next standalone server, non-root, `prisma migrate deploy` on start)
- [ ] Secrets out of compose, pinned image versions, private bucket + signed read URLs or CDN *(Done so far: compose reads Postgres password, AUTH_SECRET and S3 keys from root `.env` with dev defaults, see `.env.example`, and images are pinned to exact tags. S3 keys in `docker/seaweedfs/s3.json` stay static. Still open: private bucket + signed URLs or CDN.)*
- [ ] Move rate limiter store to Redis for multi-instance deploys (a shared Postgres store now exists: set `RATE_LIMIT_STORE=postgres`; Redis can plug into the `RateLimitStore` interface in `web/src/lib/rate-limit-store.ts`)
- [x] Nonce-based CSP with `script-src` (per-request nonce in `web/src/proxy.ts`) Exception: the static `/_global-error` page cannot carry a nonce (accepted risk, see `web/README.md`). The CSP E2E has not been run in a browser.
- [x] CSP `img-src`/`connect-src`/`default-src` derived from `UPLOAD_S3_PUBLIC_BASE_URL` and `UPLOAD_S3_ENDPOINT` (`web/src/lib/csp.ts`)
- [ ] Logging, error tracking, health endpoint, DB backups, deploy pipeline (health endpoint done; VPS kit merged; host pending)
  (structured logging: `feat/structured-logging`; backup/restore scripts: `feat/db-backup-scripts`; no error-tracking service or deploy pipeline yet; unpushed)

## Late-Shift run, 2026-12-03 (work on local branches, NOT yet in `development`)

An unattended run (03:53 to about 06:40) hit the usage limit and never resumed; git push and `gh pr create` were denied, so **nothing was pushed and no PR was opened**. About 50 local branches hold finished work based on the old `development` (d61bd4a). Status per branch is above (P4/P5) and in `LATE_SHIFT_REPORT.md` (local, git-ignored). Tick the items in this file only when the PRs merge.

- Push order, PR titles and bodies, conflict map: `.late-shift/runs/20261203-035351/scratch/T46/PR_KIT.md` (local, git-ignored). 22 PR heads; `main` and `development` untouched.
- Known merge issues: `fix/web-a11y-followups` and `fix/signed-read-avatar-paths` must be rebased onto `development` (design tokens PR #29 edits the same JSX); `fix/web-a11y-remaining-forms` conflicts in 10 files; `fix/password-signout-hardening` needs an `await` on `rateLimit` in the mobile logout route once the rate-limit store PR is in; rename the test file in `test/web-lib-unit-coverage` (`credentials.test.ts` collides with `fix/credentials-timing`).
- Not done (queued when the limit hit): T37 mobile parity gaps, T58 last parity re-check, T59/T60 rebases onto `development`, T61 backup-script hardening, T62 mobile tests, T63 these notes, T64 merge preview v3, T65 final PR kit. T57 was committed (`docs/parity-recheck-ux`) but its status was never recorded.
- Decisions needed: typed "DELETE" confirm on mobile (parity with web); mobile request timeout 20 s or 30 s; bind compose ports to 127.0.0.1 (may break LAN phone testing); loosened CSP `style-src 'unsafe-inline'` and `font-src data:` was tightened again in `fix/csp-style-font-src`, review before pushing.
- Manual checks: the local `coc_minio` container was recreated by a worker with `minio/minio:latest` on volume `cars-of-ceylon_minio_data` (no compose labels); integration tests were not run for signed read URLs and password sign-out hardening; photo flows on the phone.
- Follow-ups proposed by workers (not scheduled): `.late-shift/proposed.md` (rate-limit store circuit breaker and boot validation, mobile 404/500 handling and field errors, ADMIN write integration test, storage:cleanup cron, hosting measurements).

## Known environment notes
- Node 26 everywhere (`.nvmrc`, `engines`, CI, `web/Dockerfile`); on Windows with nvm: `nvm use 26`.
- Windows: run `npm test` from an uppercase-drive path (`D:\...`); lowercase `d:` breaks vitest.
- A native PostgreSQL on 5432 conflicts with Docker; set `DB_PORT=5433` in the root `.env`.
- `next dev` can crash with EPERM on a stale `.next`; delete `.next` first.
