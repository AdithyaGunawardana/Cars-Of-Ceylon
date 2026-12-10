# Cars-Of-Ceylon Web App

Next.js application for the web-first product experience.

## Strategy

- Web is the primary product surface.
- Mobile is built in parallel against stable web APIs.
- Backend contracts are shared by web and mobile clients.

For cross-platform features, follow this sequence:

1. Define API contract and permissions
2. Implement web flow
3. Implement mobile flow
4. Validate both clients with the same acceptance criteria

## Stack

- Next.js (App Router, TypeScript)
- Tailwind CSS
- Prisma + PostgreSQL
- Auth.js (NextAuth)
- Docker Compose for local app + DB

## Run Locally (Docker Recommended)

From repository root:

```bash
docker compose up --build
```

In a second terminal:

```bash
docker compose exec web npx prisma migrate dev --name init
docker compose exec web npm run prisma:seed
```

Open:

- <http://localhost:3000>
- S3 API (SeaweedFS): <http://localhost:9000> (access key `minioadmin` / secret `minioadmin`)
- SeaweedFS file browser (filer UI): <http://localhost:9001>

Local photo storage is [SeaweedFS](https://github.com/seaweedfs/seaweedfs) (`chrislusf/seaweedfs`, compose service `s3`,
container `coc_s3`), which replaced the archived MinIO. It creates the `cars-of-ceylon` bucket on startup; credentials and
anonymous read access for the dev and test buckets are in `docker/seaweedfs/s3.json`.

Compose reads its credentials from the root `.env` (copy `.env.example`; every variable has a local-dev default, so
nothing is required). Images are pinned to exact versions (`postgres:16.13-alpine`, `chrislusf/seaweedfs:4.54`). The S3
keys in `docker/seaweedfs/s3.json` are a static file and are not templated: if you change `S3_ACCESS_KEY` /
`S3_SECRET_KEY`, change them in that file too.

### Migrating local storage

Earlier checkouts ran MinIO (`coc_minio`). Its image is archived and its volume is root-owned, so the new SeaweedFS
service does not read it. Switching to the new server:

1. Stop the old container, because both use host port 9000: `docker stop coc_minio`.
2. Start the new service: `docker compose up -d s3`.

Photos uploaded to MinIO are **not copied automatically**. The new bucket starts empty, and the old data stays in the
`cars-of-ceylon_minio_data` volume (the name assumes the default compose project name). If you need those photos,
copy them manually, for example with the AWS CLI against the local endpoint:

```sh
# 1. Export from the old MinIO (run while coc_minio is reachable, e.g. on another host port)
aws --endpoint-url http://localhost:<minio-port> s3 sync s3://cars-of-ceylon ./local-photo-backup
# 2. Import into SeaweedFS (after `docker compose up -d s3`)
aws --endpoint-url http://localhost:9000 s3 sync ./local-photo-backup s3://cars-of-ceylon
```

Remove the old container and volume yourself once you are satisfied; the steps above do not delete anything.

## Production Image

`web/Dockerfile` is multi-stage. The `dev` target is what `docker compose` uses (source bind-mounted, `next dev`). The
`prod` target (also the default when no `--target` is given) builds a Next.js standalone server that runs as the
non-root `node` user. It contains no secrets: all configuration comes from the environment at run time.

Build and run (from the repository root; `.env.production` is your own file with `DATABASE_URL`, `AUTH_SECRET`,
`AUTH_URL`, the `UPLOAD_S3_*` variables and so on):

```bash
docker build --target prod -t cars-of-ceylon-web web
docker run --rm -p 3000:3000 --env-file .env.production cars-of-ceylon-web
```

On start the container runs `prisma migrate deploy` (it exits if the migrations cannot be applied) and then
`node server.js` on port 3000.

### Storage cleanup in the production image

`npm run storage:cleanup` runs through `tsx`, a dev dependency, so the image ships the job pre-bundled with esbuild
(`npm run build:storage-cleanup`, run during the image build) as `scripts/storage-cleanup.cjs`. It needs the same
`DATABASE_URL` and `UPLOAD_S3_*` variables as the app. Run it without `--apply` first and read the report:

```bash
docker run --rm --env-file .env.production cars-of-ceylon-web node scripts/storage-cleanup.cjs
docker run --rm --env-file .env.production cars-of-ceylon-web node scripts/storage-cleanup.cjs --apply
```

The flags `--purge-after-days=30` and `--grace-hours=24` work the same as with `npm run storage:cleanup`.

## Run Locally (Without Docker)

From `web/`:

```bash
npm install
npm run prisma:generate
npm run prisma:migrate -- --name init
npm run prisma:seed
npm run dev
```

Ensure `DATABASE_URL` in `.env` points to your PostgreSQL instance.

## Current API Foundation

- `POST /api/auth/register`
- `POST /api/auth/password/forgot`, `POST /api/auth/password/reset` (emailed single-use token; resets sign out older sessions)
- `POST /api/auth/verify/send` (authenticated), `POST /api/auth/verify/confirm`
- `GET|PATCH /api/account`, `POST /api/account/password`, `POST /api/account/avatar/upload-url`, `POST /api/account/avatar/finalize`
- `GET /api/feed` (authenticated; activity from people you follow)
- `GET /api/vehicles` (filters: `q` full-text, `search`, `manufacturer`, `model`, `year`, `yearFrom`, `yearTo`, `sort`, `color`, `fuelType`, `transmission`, `bodyType`, `page`, `pageSize`)
- `POST /api/vehicles` (authenticated)
- `GET /api/vehicles/:id`
- `PATCH /api/vehicles/:id` (authenticated, owner/moderator/admin)
- `DELETE /api/vehicles/:id` (soft delete; owner/moderator/admin), `POST /api/vehicles/:id/restore`
- Moderation: `POST /api/moderation/content` (hide/unhide), `PATCH /api/moderation/users/:id` (ban/unban), `GET /api/moderation/log`
- Storage maintenance: `npm run storage:cleanup` (dry run) / `-- --apply` removes orphaned uploads and purges vehicles soft-deleted for 30+ days
- `POST /api/vehicles/:id/events` (authenticated, owner/moderator/admin)
- `POST /api/vehicles/:id/photos/upload-url` (authenticated, owner/moderator/admin)
- `POST /api/vehicles/:id/photos/finalize` (authenticated, owner/moderator/admin; finalize by `storageKey`)
- `PATCH /api/vehicles/:id/photos/:photoId` (caption), `DELETE /api/vehicles/:id/photos/:photoId` (owner/moderator/admin)
- `PATCH|DELETE /api/vehicles/:id/events/:eventId`, `GET|POST /api/users/:id`, `POST|DELETE /api/users/:id/follow`
- `POST /api/reports` (authenticated; create moderation report)
- `GET /api/reports` (moderator/admin report queue)
- `PATCH /api/reports/:id` (moderator/admin status update)

## Current Web Routes

- `/` (landing page with live archive statistics), `/vehicles`, `/vehicles/[id]`, `/vehicles/new`, `/users/[id]`
- `/feed` (people you follow), `/account` (profile, avatar, password, email verification), `/account/vehicles` (restore deleted vehicles)
- `/login`, `/register`, `/forgot-password`, `/reset-password`, `/verify-email`
- `/moderation/reports`, `/moderation/log` (moderator/admin)
- `/sitemap.xml`, `/robots.txt`, per-vehicle Open Graph images

The global top navigation now links to Moderation for moderator/admin users only.

Vehicle detail now includes owner/moderator/admin controls to update metadata and delete entries.

## Development Guidelines

- Keep validation and business rules server-side.
- Keep response shapes consistent and mobile-friendly.
- Add or update API contracts before building cross-platform UI.
- Use feature flags when a feature is not fully ready on both clients.

### Read visibility: public and private profiles

Who may see a vehicle (and, through it, its events and photos) is decided in one place, `src/lib/visibility.ts`.
Accounts have `profileVisibility` (`PUBLIC` by default, or `PRIVATE`); follows have `status` (`PENDING` or
`ACCEPTED`). The rule, strictest first: deleted vehicles are moderator/admin only; hidden and `PRIVATE` vehicles are
owner + moderators/admins; a `PUBLIC` vehicle of a `PUBLIC` account is public; a `PUBLIC` vehicle of a `PRIVATE`
account is visible to the owner, moderators/admins and ACCEPTED followers only. Anyone else gets the same answer as for a
vehicle that does not exist (404, or simply absent from lists, counts, search, feed and sitemap).

- Single records: `viewerCanSeeVehicle(viewer, vehicle)` (async) or `canViewVehicleWith(viewer, vehicle, access)` (pure,
  when the owner's visibility and the follow status are already loaded). Load the viewer with `resolveViewer(userId)`.
- Lists and counts: `listedVehicleWhere(viewer)` for vehicles, `listedContentWhere(viewer)` for events/photos, and
  `listedVehicleSql(viewer)` for raw SQL (the full-text search). Combine the vehicle builder with other conditions via
  `AND`, not by spreading, when they touch `createdBy`.
- SEO (metadata, OG images, sitemap) always uses the signed-out view (`publiclyIndexable` in `src/lib/seo.ts`).
- New read paths must use this module; owner-only or moderator-only reads carry a one-line comment saying why not.
- Real-database leak tests: `tests/integration/private-profiles.integration.test.ts`.

Limitation: in public bucket mode (`UPLOAD_S3_READ_MODE=public`) a photo URL is a plain bucket URL. The app never returns
it to someone who may not see the vehicle, but a URL that was already shared (or seen while the account was public)
keeps working. Signed read URLs (`UPLOAD_S3_READ_MODE=signed`, below) are the real fix.

### Content Security Policy: storage origins

`default-src`, `img-src` and `connect-src` are derived at runtime (`src/lib/csp.ts`) from two env vars: the origin of
`UPLOAD_S3_PUBLIC_BASE_URL` (photo display) and the origin of `UPLOAD_S3_ENDPOINT` (presigned PUT uploads and
signed-read GET URLs). `img-src` is `'self' data: blob:` plus those origins; `connect-src` is `'self'` plus them;
`default-src` is `'self'`. Invalid or non-http(s) values are ignored. If neither yields an origin, these directives are
omitted and images and connections stay unrestricted. The values are read per request, so set them in the server
environment.

### Content Security Policy: styles and fonts

Every page gets `style-src-elem 'self' 'nonce-<nonce>'; style-src-attr 'unsafe-inline'; font-src 'self'`
(`styleFontCspDirectives` in `src/lib/csp.ts`, unit-tested in `src/lib/csp.test.ts` and `src/proxy.test.ts`).

- Stylesheets and `<style>` elements: nonce, no `'unsafe-inline'`. Next stamps the request nonce on its stylesheet links
  and inline styles (`node_modules/next/dist/docs/01-app/02-guides/content-security-policy.md`, "How nonce support works"
  and its production example `style-src 'self' 'nonce-${nonce}'`). A production build served with this policy
  rendered `/`, `/vehicles`, `/login`, `/register` and a 404 in headless Chromium with zero CSP violations, hydrated
  (`window.next` present) and loaded the Manrope and Noto Serif fonts. Those pages contain no `<style>` element and no
  `style=""` attribute; the stylesheet is `<link rel="stylesheet" nonce=...>`.
- Development keeps `style-src-elem 'unsafe-inline'` (Next's dev server injects un-nonced style tags; the Next guide
  does the same).
- `style-src-attr 'unsafe-inline'` is kept on purpose. Next's static `/_global-error` page (the 500 fallback, see below)
  is prerendered with `style=""` attributes and a `<style>` element and no nonce, so it needs attributes allowed to keep
  its layout (its `<style>` with the dark-mode colour variables is blocked, so that page is light-only). React style
  props set on the client go through the CSSOM and are not blocked, and the one such use today, the upload progress bar
  in `photo-upload-form.tsx`, is client-only (rendered only while uploading). Residual risk: an attacker who can inject
  HTML could use `style=""` for UI redress or CSS-based data exfiltration, but not to run script, which is covered by
  the nonce `script-src`. Revisit if the 500 page is made dynamic.
- Browsers without `style-src-elem`/`style-src-attr` (before Chrome 75, Firefox 105, Safari 15.4) fall back to
  `default-src 'self'` (when a storage origin is configured) and would lose inline styles; they are not supported.
- `font-src 'self'`: `next/font/google` downloads Manrope and Noto Serif at build time and serves them from
  `/_next/static/media/*.woff2` (`src/app/layout.tsx`; the built CSS has `@font-face` with relative `url(../media/...)`
  and no `data:` URL or external font host). No `data:` and no third-party font origin is needed.

### Content Security Policy: known gap on the static 500 page

`src/proxy.ts` sends a per-request nonce CSP with a strict `script-src`. Next can only stamp the nonce on pages
rendered per request (`node_modules/next/dist/docs/01-app/02-guides/content-security-policy.md`, "Static vs Dynamic
Rendering with CSP"). Next's own `/_global-error` route is always prerendered at build time, and the build copies its
HTML to `.next/server/pages/500.html` (`moveExportedAppGlobalErrorTo500` in `node_modules/next/dist/build/index.js`).
That file contains `<script>` tags with no `nonce` attribute, so when Next falls back to it the browser blocks those
scripts: the error text still shows, but the page does not hydrate.

Tried and rejected: an `app/global-error.tsx` with `export const dynamic = "force-dynamic"` still built as a static
`/_global-error.html`. Accepted risk for now: the page is a last-resort fallback, and errors thrown inside the app are
handled by `src/app/error.tsx`, which renders inside the dynamic request and gets the nonce.

## Shared API Contracts

The backend now centralizes request/response schemas so web and mobile can stay aligned on stable payload shapes.

- Shared error contract: `src/lib/contracts/api-contracts.ts`
- Vehicle and event contracts: `src/lib/contracts/vehicle-contracts.ts`
- Photo upload/finalize contracts: `src/lib/contracts/photo-contracts.ts`

Current route handlers import these contracts directly, and route tests assert response payloads against the same schemas.

## Upload Storage Configuration

Set the following variables in `web/.env` for signed image uploads:

- `UPLOAD_S3_ENDPOINT`
- `UPLOAD_S3_REGION`
- `UPLOAD_S3_BUCKET`
- `UPLOAD_S3_ACCESS_KEY_ID`
- `UPLOAD_S3_SECRET_ACCESS_KEY`
- `UPLOAD_S3_PUBLIC_BASE_URL` (optional)

Current upload limits:

- Allowed types: `image/jpeg`, `image/png`, `image/webp`
- Max size: 10 MB

For Docker Compose, these variables are already configured to use the local SeaweedFS bucket `cars-of-ceylon`.

### Private bucket: signed read URLs (optional)

By default (`UPLOAD_S3_READ_MODE=public`) photo and avatar URLs are the stored `UPLOAD_S3_PUBLIC_BASE_URL` links, so the bucket must allow
public reads. Set `UPLOAD_S3_READ_MODE=signed` to keep the bucket private: the app then serves short-lived presigned GET URLs instead.
All read URLs are produced by `resolveReadUrl` in `src/lib/read-url.ts`; `buildObjectUrl` (`src/lib/upload-config.ts`) only builds the
URL stored in the database at upload time.

- `UPLOAD_S3_READ_URL_TTL_SECONDS` (default `3600`, clamped to 60..604800): URL lifetime. Signing time is snapped to half-TTL windows, so a
  URL stays valid for at least half the TTL and repeated requests in a window return the identical URL (browser caching keeps working).
- Trade-offs: every page or API response that shows a photo signs one URL per photo (local, no network call), but responses are no longer
  stable across windows, so CDN or shared caching of HTML/JSON is weaker and a copied image link stops working after the TTL. Presigned URLs
  are signed for `UPLOAD_S3_ENDPOINT`, so that host must be reachable by browsers and phones. Links copied into external clients
  (for example link previews) expire too.
- CDN alternative: keep `public` mode, put a CDN (CloudFront with origin access control, Cloudflare in front of R2) in front of the bucket,
  and set `UPLOAD_S3_PUBLIC_BASE_URL` to the CDN origin. Better cache hit rates and stable URLs, at the cost of publicly readable objects.
- Avatars are signed everywhere they are read: public profile pages, `GET/PATCH /api/account`, the account settings form preview, the
  mobile `user.image` (login/refresh) and the Bearer-session image. Only the object key (`avatarKey`) and the public URL are stored; a signed
  URL is never written. If a client sends one back in `PATCH /api/account` `image` (the settings form does), the server recognises it by its
  key and treats it as "unchanged". The `publicUrl` in the vehicle photo `upload-url` response is a presigned read URL in signed mode (clients
  use `storageKey` to finalize and do not depend on it). The NextAuth cookie session still carries the stored URL from sign-in; the web app
  does not display it. Existing data is unchanged; switching mode needs no migration.

### Production bucket CORS

Browsers upload straight to the bucket with a presigned `PUT`, so on AWS S3 / Cloudflare R2 the bucket must allow your site origin
(local SeaweedFS allows all origins by default, which is why local development works without this). Apply the rule with:

```
UPLOAD_CORS_ORIGINS=https://cars.example.com npm run storage:cors
```

The script refuses wildcard origins and prints the rules the provider reports back. SeaweedFS also supports it, so the
rule can be tried locally first.

### Scheduled maintenance

`npm run storage:cleanup -- --apply` removes unreferenced photo/avatar uploads (older than 24h) and permanently purges vehicles that
have been soft-deleted for 30+ days. Run it daily from your scheduler (cron, a platform scheduled job, or a CI schedule) with the
production `DATABASE_URL` and `UPLOAD_S3_*` variables; run without `--apply` first to review the report.

## Email Configuration

Password reset and email verification send mail through `src/lib/mailer.ts`:

- `SMTP_URL` (for example `smtps://user:pass@smtp.example.com:465`) and `MAIL_FROM` enable real delivery via nodemailer.
- Without `SMTP_URL`, development prints the message (including the link) to the server log; production logs an error and sends nothing.
- Links use `AUTH_URL` (or `NEXT_PUBLIC_SITE_URL`) as the site origin.

## Rate Limiting

Rate limits (login, register, password reset, reports, uploads, mobile refresh) are fixed windows kept in a pluggable store.
`RATE_LIMIT_STORE` selects it:

- `memory` (default): per-process counters. Fine for local development and a single instance; each instance counts separately.
- `postgres`: counters in the app database (table `RateLimitBucket`, one atomic upsert per request), shared by every instance.
  Run `npx prisma migrate deploy` first. If the database errors, requests fall back to per-instance memory counters instead of failing.

A circuit breaker (`src/lib/circuit-breaker.ts`) wraps non-memory stores so an outage does not make every request wait for the database.
After `RATE_LIMIT_BREAKER_FAILURE_THRESHOLD` (5) consecutive failures the store is skipped for `RATE_LIMIT_BREAKER_COOLDOWN_MS` (30 s)
and memory counters are used; then a single probe request tries the store again (success closes the breaker, failure re-opens it).
Opening and recovery are each logged once. Both constants live in `src/lib/rate-limit.ts`; the memory store is never wrapped.

`GET /api/health` reports the store and breaker state: `rateLimit: { store: "memory" | "postgres" | "custom", breaker: "closed" | "open" | "half-open" | null, degraded: boolean }`
(`breaker` is `null` for the memory store; `degraded` is true only while the breaker is open). An open breaker never changes the HTTP status
(still 200 while the database answers, 503 only when it does not); no errors, URLs or secrets are included.

Expired rows are deleted while serving requests (at most once a minute per instance) and by `npm run storage:cleanup -- --apply`.
Unknown values are rejected at server start (`register` in `src/instrumentation.ts`), so a typo fails fast instead of on the first rate-limited request. To add another backend such as Redis, implement `RateLimitStore`
(`src/lib/rate-limit-store.ts`) and add it to `createRateLimitStore` in `src/lib/rate-limit.ts`.

## Logging and Error Reporting

Server code logs through `src/lib/logger.ts` (no dependencies): one JSON object per line with `level`, `time`, `msg` and `context`;
pretty-printed when `NODE_ENV=development`. Values under sensitive keys (password, token, cookie, authorization, secret, email, session...)
are redacted automatically, but still avoid passing them.

- `LOG_LEVEL` = `debug` | `info` | `warn` | `error` | `silent` (default `info`).
- Unhandled server errors reach `onRequestError` in `src/instrumentation.ts`, which calls `reportError(error, context)`.
- `reportError` in `src/lib/logger.ts` is the seam for an error-tracking service: today it only logs; forward to the chosen service at the marked TODO.

## API Smoke Check

With the app stack running, execute:

```bash
cd web
npm run smoke:api
```

Optional override:

```bash
SMOKE_BASE_URL=http://localhost:3000 npm run smoke:api
```
