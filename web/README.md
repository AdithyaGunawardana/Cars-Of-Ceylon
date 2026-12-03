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

### Content Security Policy: storage origins

`default-src`, `img-src` and `connect-src` are derived at runtime (`src/lib/csp.ts`) from two env vars: the origin of
`UPLOAD_S3_PUBLIC_BASE_URL` (photo display) and the origin of `UPLOAD_S3_ENDPOINT` (presigned PUT uploads and
signed-read GET URLs). `img-src` is `'self' data: blob:` plus those origins; `connect-src` is `'self'` plus them;
`default-src` is `'self'` (with `style-src 'self' 'unsafe-inline'` and `font-src 'self' data:`). Invalid or non-http(s)
values are ignored. If neither yields an origin, these directives are omitted and images and connections stay
unrestricted. The values are read per request, so set them in the server environment.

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

For Docker Compose, these variables are already configured to use the local MinIO bucket `cars-of-ceylon`.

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
