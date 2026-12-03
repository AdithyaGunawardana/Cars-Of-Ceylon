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
- MinIO API: <http://localhost:9000>
- MinIO Console: <http://localhost:9001> (minioadmin / minioadmin)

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

For Docker Compose, these variables are already configured to use the local MinIO bucket `cars-of-ceylon`.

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
(MinIO allows it by default, which is why local development works without this). Apply the rule with:

```
UPLOAD_CORS_ORIGINS=https://cars.example.com npm run storage:cors
```

The script refuses wildcard origins and prints the rules the provider reports back. It is not supported by MinIO (set
`MINIO_API_CORS_ALLOW_ORIGIN` there instead).

### Scheduled maintenance

`npm run storage:cleanup -- --apply` removes unreferenced photo/avatar uploads (older than 24h) and permanently purges vehicles that
have been soft-deleted for 30+ days. Run it daily from your scheduler (cron, a platform scheduled job, or a CI schedule) with the
production `DATABASE_URL` and `UPLOAD_S3_*` variables; run without `--apply` first to review the report.

## Email Configuration

Password reset and email verification send mail through `src/lib/mailer.ts`:

- `SMTP_URL` (for example `smtps://user:pass@smtp.example.com:465`) and `MAIL_FROM` enable real delivery via nodemailer.
- Without `SMTP_URL`, development prints the message (including the link) to the server log; production logs an error and sends nothing.
- Links use `AUTH_URL` (or `NEXT_PUBLIC_SITE_URL`) as the site origin.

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
