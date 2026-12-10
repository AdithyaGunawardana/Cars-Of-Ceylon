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
  - 2026-12-02 USB test (sign-in, browse, create/edit): works. Findings: vague validation errors on register, no way to reach account settings or deleted vehicles, keyboard covers bottom of forms, sign-in card clipped. Fixed and merged in PR #32. The fixes and admin moderation were re-tested on 2026-12-07 (see the section below); photos are still untested (port 9000 is taken on the phone, `adb reverse` fails).

## P5 - Production
- [ ] **Decide the hosting target and buy a domain first** (needed by email DNS records, the bucket's public URL and CORS origin, and `AUTH_URL`). The Dockerfile, rate-limit store, secrets and CSP choices all depend on the host. Candidates: a PaaS with managed Postgres (Railway, Render, Fly.io), Vercel plus a managed Postgres, or a VPS with Docker Compose.
- [ ] **Stand up a free-tier staging deploy early** (before the rest of P5) to catch host-specific problems, and use it for the real-service checks listed under P3.
- [x] Make `storage:cleanup` runnable in the production image (bundled to `scripts/storage-cleanup.cjs` with esbuild at build time; run `node scripts/storage-cleanup.cjs [--apply]` in the image, see `web/README.md`)
- [x] Replace the frozen Bitnami legacy MinIO image used for local dev and CI (the upstream project is archived) with a maintained S3-compatible server. *(SeaweedFS `chrislusf/seaweedfs:4.54`, compose service `s3` on the same ports 9000/9001 and bucket `cars-of-ceylon`; config in `docker/seaweedfs/s3.json`; CI uses the same image.)*
- [x] Multi-stage production Dockerfile (`web/Dockerfile`, target `prod`: Next standalone server, non-root, `prisma migrate deploy` on start)
- [ ] Private bucket + signed read URLs or CDN *(Compose secrets and pinned images are done. Signed read URLs are implemented, including avatars, mobile `user.image` and the session (`UPLOAD_S3_READ_MODE=signed`, see `web/README.md`). Still open: actually making the production bucket private.)*
- [ ] Move rate limiter store to Redis for multi-instance deploys (a shared Postgres store now exists: set `RATE_LIMIT_STORE=postgres`; Redis can plug into the `RateLimitStore` interface in `web/src/lib/rate-limit-store.ts`)
- [x] Nonce-based CSP with `script-src` (per-request nonce in `web/src/proxy.ts`) Exception: the static `/_global-error` page cannot carry a nonce (accepted risk, see `web/README.md`). The CSP E2E has not been run in a browser.
- [x] CSP `img-src`/`connect-src`/`default-src` derived from `UPLOAD_S3_PUBLIC_BASE_URL` and `UPLOAD_S3_ENDPOINT` (`web/src/lib/csp.ts`)
- [ ] Logging, error tracking, health endpoint, DB backups, deploy pipeline (structured logging, health endpoint and backup scripts done; error-tracking service, backup scheduling and deploy pipeline pending host choice)

## Late-Shift run, 2026-12-03 (landed in `development` on 2026-12-03, PRs #32-#54)

An unattended run produced about 50 local branches and was then pushed as 23 PRs and merged in dependency order, each after green CI (`web-quality`, `web-integration`, `mobile-quality`, `branch-name`). `main` was not touched.

Its three leftover branches were superseded by run 2 (below) and the late-shift T58, T61 and T62 tasks were done there.

Decisions needed: typed "DELETE" confirm on mobile (parity with web); mobile request timeout 20 s or 30 s; bind compose ports to 127.0.0.1 (may break LAN phone testing).

Manual checks:
- The local `coc_minio` container was recreated by a worker with `minio/minio:latest` on volume `cars-of-ceylon_minio_data`. Dev and CI now use SeaweedFS (`docker compose up -d`); recreate local storage and read the migration note in `web/README.md`.
- The CSP browser E2E and the signed-read-URL flow have only run in CI, not against a real bucket.
- Photo flows on the phone (port 9000 is taken on the S23, so `adb reverse` fails; photos need a workaround over USB).

Follow-ups proposed by workers (not scheduled): `.late-shift/proposed.md` (local): rate-limit store circuit breaker and boot validation, mobile 404/500 handling and field errors, ADMIN write integration test, storage:cleanup cron, hosting measurements (`docs/HOSTING_OPTIONS.md`).

## Phone and admin test, 2026-12-07, and requested features

Results (S23 as a normal user, then as admin): the field-error messages, keyboard handling, Me-tab links, reporting, moderation queue, hide/unhide, ban, audit log, admin access to private vehicles and the same-error sign-in rule all work. Not yet checked: photo upload and display on the phone, and that a password change on one device signs out the phone.

Bugs and gaps found:
- [ ] **Unbanned user cannot sign in** ("Invalid email or password"). The database shows the unban worked (`bannedAt` cleared, password hash intact, `USER_UNBAN` logged), and `verifyCredentials` only rejects banned or unknown users, so the likely cause is the sign-in limit (10 attempts per email and IP per 15 minutes): attempts made while banned count against it, and the web form shows `throttled` as the same "Invalid email or password" (mobile shows "Too many sign-in attempts"). Confirm by waiting 15 minutes or restarting the server, then fix: show a throttled message on web, and do not count attempts against a banned account (or reset the counter on unban).
- [ ] **Audit log is hard to find.** Web: the "Audit log" link in the header (moderators and admins only). Mobile: Me, then Account settings, then Audit log. Surface it better in the redesign (for example a Moderation menu with Reports and Audit log).
- [ ] Test the "password change signs out other sessions" check from a script or a written step list: sign in as user A on the phone, change A's password on the web, and the phone is signed out within about 15 minutes (on its next token refresh).
- [ ] Finish the photo checks on the phone (needs the SeaweedFS storage and Wi-Fi mode, see `docs/MOBILE_DEV.md`).

Requested features (web and mobile, decide the open questions first):
- [ ] **User search.** People can only be found today through a vehicle's author link. Add search for users next to the vehicle search:
  - API: `GET /api/users?q=&page=` returning id, name, avatar, bio and counts; match on name (trigram/ILIKE with a GIN index, like vehicle search); exclude banned users for everyone except moderators; rate-limited like other reads.
  - Web: a "People" tab or toggle on the search page and a `/users` results list linking to `/users/[id]`. Mobile: a Cars/People toggle on the search tab.
  - Moderators and admins can also search by email and see banned accounts (marked), so they can reach a profile to moderate it.
  - Tests: query, pagination, banned filtering, role-based email search, UI.
- [ ] **Public and private profiles** (like Instagram). A private user's `PUBLIC` vehicles, and their events and photos, are visible only to approved followers (and the user and moderators). They can still view and contribute to other people's public content, and their name stays visible on it. Needs these decisions first:
  - **Decided 2026-12-10:** following a private account needs the owner's approval. Add `Follow.status` (`PENDING` or `ACCEPTED`), a requests inbox, and accept, decline and remove-follower actions. Existing follows become `ACCEPTED`; existing accounts default to public.
  - **Decided:** a stranger on a private profile sees name, avatar, bio and follower counts, but no vehicles, events or photos.
  - **Decided:** the per-vehicle `PUBLIC` or `PRIVATE` choice stays identical for every account. A `PRIVATE` vehicle is owner-only (and moderators), for public and private accounts alike. A `PUBLIC` vehicle is visible platform-wide when the owner's account is public, and only to approved followers (plus the owner and moderators) when the account is private. So the rule is: `PRIVATE` vehicle: owner; `PUBLIC` vehicle on a public account: everyone; `PUBLIC` vehicle on a private account: approved followers. Changing an account between public and private changes who can see its `PUBLIC` vehicles immediately, with no per-vehicle edits.
  - Work: `User.profileVisibility` enum (migration), one shared visibility rule used by the vehicle queries, feed, profile, search (vehicles and users), photo and event reads, SEO (sitemap, metadata and OG images must not leak private accounts), signed-URL read paths and the mobile API. A settings toggle on web and mobile. Tests for every read path (this is a leak risk, so integration tests with real rows are required) and contract and doc updates.
- [ ] Contributions on a private account's vehicles by non-followers: not allowed (they cannot see it).

## Late-Shift run 2, 2026-12-04 (landed in `development` on 2026-12-10, PRs #60-#65)

The second unattended run produced about 53 local branches. They were bundled by theme, conflicts resolved by hand, and merged after green CI (PRs #60 web hardening, #61 web a11y, #62 web features, #64 mobile, #63 docs, #65 tests; the integration tests it wrote but could not run were run by CI for the first time).

Landed: rate-limit boot check and circuit breaker (state in `/api/health`), password change vs in-flight mobile refresh race, hidden content excluded from public counts, shared `apiError`/`parseJsonBody` helpers with P2002/P2025 mapping, log redaction, backup-script hardening, style-element nonce CSP (`font-src 'self'`), more a11y labels, `GET /api/account/reports` and own-reports on web and mobile, photo uploader name, visibility on vehicle create (web and mobile), mobile field errors/filters/not-found/validation parity/touch targets, ~600 web and ~280 mobile tests, READMEs and an env-var audit.

Not done by the run (21 queued tasks never started): query efficiency review, TESTING and ARCHITECTURE docs, a CI review, more route tests and the final parity ticks. Partial: route tests for the new 409/404 mappings; three routes still use the old error shape (`mobile/auth/logout`, `photos/finalize`, `photos/[photoId]`) plus `account/reports`.

Decisions raised by the run: reject restore past the 30-day purge window (the route does not check it); whether banned users' names and vehicles appear in the sitemap, `createdBy` and photo uploader; whether query-param and mobile-auth 400s return `details`; migrate `errorResponse` in `api-auth.ts` to `apiError`; give text links a 44x44 touch target; runtime response guards on mobile.

Still unverified: photo upload and display on the phone and under the new CSP in a real browser with the SeaweedFS storage; the local `coc_minio` container still returns 404 on uploads (use the compose SeaweedFS).

## Known environment notes
- Node 26 everywhere (`.nvmrc`, `engines`, CI, `web/Dockerfile`); on Windows with nvm: `nvm use 26`.
- Windows: run `npm test` from an uppercase-drive path (`D:\...`); lowercase `d:` breaks vitest.
- A native PostgreSQL on 5432 conflicts with Docker; set `DB_PORT=5433` in the root `.env`.
- `next dev` can crash with EPERM on a stale `.next`; delete `.next` first.
