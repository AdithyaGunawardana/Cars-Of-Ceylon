# Session handoff (updated 2026-12-03)

Context for a new working session. Read this, then `CLAUDE.md`, `CONTRIBUTING.md` and `docs/TODO.md` (the source of truth for remaining work). Delete or update this file once its items are done.

## The project

**Cars of Ceylon**: a community archive of vehicles in Sri Lanka. Users register vehicles (identifier, plate, make/model/year, attributes), add a timeline of events and photos, follow each other, and report content; moderators hide content, ban users and review reports.

| Part | Stack | Where |
| --- | --- | --- |
| Web + API | Next.js 16 (App Router, read `web/AGENTS.md`: APIs differ from older Next), next-auth, Prisma 7, PostgreSQL, zod | `web/` |
| Photo storage | S3-compatible (SeaweedFS locally via Docker, compose service `s3`), presigned PUT uploads | `docker-compose.yml`, `web/src/lib/storage.ts` |
| Mobile | Expo SDK 58, React Native 0.88, React 19.3, Expo Router, TypeScript 6 | `mobile/` |
| Runtime | **Node 26** everywhere (`.nvmrc`, `engines`, CI, `web/Dockerfile`); `nvm use 26` | |

Docs: `web/README.md` (local setup, storage commands), `docs/MOBILE_DEV.md` (running the app on a phone), `docs/API_CONTRACTS.md`, `docs/TODO.md`.

## Rules (must follow)

- Never push, force-push, merge into or delete `main`. Only `development` is promoted to `main`, at the final release.
- Work on a branch named `<type>/<description>` (`feat|fix|hotfix|chore|docs|refactor|test`, lowercase, hyphens, 3-50 chars) or `release/vX.Y.Z`; open a PR to `development`; merge commits only; merge only after CI is green.
- Do not change repository settings, rulesets or branch protection unless the user asks.
- Keep the user's personal details out of external services. Never print `SEED_ADMIN_PASSWORD`.

## What is done

- **P0-P3 (web)**: security fixes, photo upload hardening, rate limits, report workflow, moderation (hide/unhide, ban, audit log), profiles and account settings, password reset and email verification, soft delete + restore + 30-day purge (`npm run storage:cleanup`), ranked search, filters, follow feed, SEO, bucket CORS tooling (`npm run storage:cors`), one UI theme.
- **P4 (mobile)**, merged in PRs #23-#28:
  - Server token sign-in for the app: `POST /api/mobile/auth/login|refresh|logout`. 15-min HS256 access JWT (key derived from `AUTH_SECRET`) sent as `Authorization: Bearer`; opaque single-use 30-day refresh tokens stored hashed in `MobileRefreshToken`, rotating within a family; replaying a used token revokes the family; 180-day cap per device; bans and password resets apply. Code: `web/src/lib/mobile-tokens.ts`, `web/src/auth.ts` (`getAuthSession` accepts Bearer or cookie).
  - App: Expo Router screens in `mobile/src/app` (sign-in, forgot password, tabs, vehicle detail/new/edit, account settings, deleted vehicles, moderation log, user profile); refresh token in `expo-secure-store`; full feature parity with the web, including moderator tools; API address auto-detected from Expo, override with `EXPO_PUBLIC_API_BASE_URL`; release builds refuse non-https APIs; EAS profiles in `mobile/eas.json`.
- **Node 26 migration** (PR #30). **Design tokens** (PR #29, web).
- **CI**: `web-ci.yml` (web-quality, web-integration), `mobile-ci.yml` (mobile-quality: lint, typecheck, jest, Android bundle), `branch-name.yml`. Required checks on `main`: web-quality, web-integration, branch-name, pr-source, mobile-quality; on `development`: the same without pr-source. Skipped jobs count as passing.
- **Tests (all green on Node 26)**: web 124 unit, 66 integration (real Postgres + S3), 19 Playwright E2E; mobile 61 jest tests.

## Open items, in order

1. ~~PR #29 `refactor/design-tokens`~~ **Merged** into `development` on 2026-12-02 (after updating the branch; CI green). Two one-off hex colours remain (`#5b403c` follow-button hover, `#406c50` report-form success text); fold them into the tokens during the redesign.
1b. **Late-Shift output (2026-12-03)**: merged into `development` as PRs #32-#54 (mobile phone-test fixes, production Dockerfile and VPS kit, SeaweedFS, rate-limit store, nonce CSP, logging, backups, signed read URLs, a11y, tests, docs). The second run (PRs #60-#65, 2026-12-10) is merged too; see the two "Late-Shift run" sections in `docs/TODO.md`. Phone and admin checks passed on 2026-12-07 except photos. Next: user search, public/private profiles (decisions recorded in the TODO), then the UI redesign and P5.
2. **Phone testing** (user): run the app on the Samsung S23 and collect notes. Wi-Fi from phone to PC does not work on this network (cause never found; the user chose to leave it). Use **USB**: see "Over USB instead of Wi-Fi" in `docs/MOBILE_DEV.md`. Always start with `npm start` (Expo Go mode), never a bare `npx expo start`.
3. **UI redesign** from the user's design in **Stitch** (via the Stitch connector) and/or a `design.md` the user has written. One pass over web and mobile. Include:
   - **Known bug**: on the phone the sign-in card is wider than the screen and clipped on the right. `mobile/src/app/sign-in.tsx` and `forgot-password.tsx` use `ScrollView contentContainerStyle={styles.authCard}` inside a centered `SafeAreaView`, so the ScrollView sizes itself to its content. Fix: make the ScrollView full width (`style={{ width: "100%" }}` / `flex: 1`) and put the card inside it.
   - Mobile colours live in `mobile/src/lib/theme.ts`; shared UI pieces in `mobile/src/components/ui.tsx`.
   - Fold in the user's phone-testing notes.
4. **P5 - production** (see `docs/TODO.md`): ask the user's budget and compare 2-3 hosts (PaaS with managed Postgres, Vercel + managed Postgres, or a VPS with Docker Compose); buy a domain; free-tier staging deploy first; then the real-service checks: email provider + domain DNS (SPF/DKIM/DMARC), real bucket + `storage:cors`, scheduled `storage:cleanup -- --apply`, `prisma migrate deploy`. Also: multi-stage production Dockerfile, make `storage:cleanup` run in the production image (it uses `tsx`, a dev dependency), Redis rate-limit store, nonce-based CSP, logging/error tracking/health/backups, replace `REPLACE-WITH-YOUR-DOMAIN` in `mobile/eas.json`, EAS builds (needs an Expo account).
5. **Release**: promote `development` to `main` via a `release/vX.Y.Z` PR at the end. Dependabot alerts shown on `main` are already fixed on `development` and clear then.

Smaller known items: 3 moderate `npm audit` findings in Expo build tooling (no non-breaking fix; not shipped in the app); limits listed under "Design notes and known limits" in `docs/TODO.md`.

## Running it locally (Windows)

```powershell
docker start coc_db coc_s3         # Postgres + S3 (SeaweedFS); first time: docker compose up -d db s3
cd web; npm run dev                # http://localhost:3000
cd mobile; npm start               # Expo Go (add -- --localhost for USB)
```

Admin login: `admin@carsofceylon.local` with `SEED_ADMIN_PASSWORD` from `web/.env`. Without `SMTP_URL`, emails are printed in the `npm run dev` terminal.

Checks before a PR:
- web: `npm run lint`, `npx tsc --noEmit`, `npm test`, `npm run test:integration`, `npm run test:e2e`
- mobile: `npm run lint`, `npm run typecheck`, `npm test`

## Environment gotchas

- Run vitest (`npm test`, integration) from **PowerShell** with an uppercase `D:\` path; git-bash `/d/...` or lowercase `d:` paths fail with "Cannot read properties of undefined (reading 'config')".
- In bash use `python`, not `python3`.
- A stale `next dev` on port 3000 can serve an old Prisma client (500 on login): stop it and restart. `next dev` can hit EPERM on a stale `.next`: delete `.next`.
- Mobile: never put test files under `mobile/src/app` (Expo Router bundles them as routes; tests go in `src/__tests__` or next to libs). Typed-route types in `mobile/.expo/types` regenerate only while `expo start` runs. Do not add `expo-modules-core` as a direct dependency (jest finds it through `moduleDirectories`). Install Expo packages with `npx expo install`.
- A native PostgreSQL on 5432 conflicts with Docker; set `DB_PORT=5433` in the root `.env`.
