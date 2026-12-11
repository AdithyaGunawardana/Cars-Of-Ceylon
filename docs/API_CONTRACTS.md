# Cars-Of-Ceylon: API Contracts

This document defines the API contracts that both **web** and **mobile** implementations must follow. These contracts are the source of truth for cross-platform consistency.

## Overview

- **Backend**: Next.js App Router API routes (server-side validation with Zod)
- **Database**: PostgreSQL with Prisma ORM
- **Authentication**: Auth.js (NextAuth) with JWT sessions
- **Shared Contracts**: Located in `web/src/lib/contracts/`

All API responses follow a consistent error format:

```json
{
  "error": "Human-readable error message",
  "details": {
    "field": ["Validation error for field"]
  }
}
```

---

## Authorization Model

All mutation endpoints (POST, PATCH, DELETE) enforce permission checks. Actors are classified as:

- **Owner**: User who created the resource (Vehicle, Report)
- **Moderator**: User with `role === "MODERATOR"`
- **Admin**: User with `role === "ADMIN"`

Policy: **Owner OR Moderator OR Admin** can perform protected actions.

User Roles (from database):
```
enum UserRole {
  USER      // Regular user (no moderation rights)
  MODERATOR // Can review and resolve reports
  ADMIN     // Can perform all moderation actions
}
```

### Read visibility (public/private profiles)

Every read path follows one rule, implemented once in `web/src/lib/visibility.ts`. For viewer V, owner O and
vehicle X (moderators/admins keep the reach they always had):

| Vehicle X | O's `profileVisibility` | Who can see X (and its events/photos) |
|---|---|---|
| soft-deleted | any | moderators/admins |
| hidden by a moderator | any | O, moderators/admins |
| `visibility: PRIVATE` | any | O, moderators/admins |
| `visibility: PUBLIC` | `PUBLIC` (default for every account) | everyone |
| `visibility: PUBLIC` | `PRIVATE` | O, moderators/admins, and users with an **ACCEPTED** follow of O |

- Anyone else gets exactly the answer for a vehicle that does not exist: `404 { "error": "Vehicle not found" }` from
  `GET /api/vehicles/:id`, `POST /api/reports` and the owner/moderator write endpoints (`PATCH`/`DELETE
  /api/vehicles/:id`, events, photo upload/finalize; `404 { "error": "Photo not found" }` for
  `PATCH`/`DELETE /api/vehicles/:id/photos/:photoId`), `vehicle: null` in `GET /api/account/reports`, and absence
  from every list, count, search result, feed and sitemap. Write endpoints answer `403` only to callers who may see
  the vehicle but not manage it. A PENDING follow request gives no access.
- A suspended account, and a session issued before the account's last password reset, read every public endpoint
  exactly like a signed-out visitor (no owner, moderator or follower reach), in line with `403 Account suspended` on
  protected calls and with people search.
- Lists (`GET /api/vehicles` incl. `q` text search, the profile's `vehicles` for non-owners, `vehicleCount` in
  `GET /api/users`, the feed, the sitemap) only contain *listed* vehicles: `PUBLIC`, not hidden, not deleted, and
  passing the account rule for the caller. Your own PRIVATE or hidden vehicles are not listed in public lists (your
  own profile still shows them).
- SEO output (page metadata, Open Graph images, sitemap) is always computed for a signed-out visitor, so nothing of a
  private account's vehicles is indexed.
- Follower and following counts, `relationship.isFollowing` and the feed consider **ACCEPTED** follows only.
- A PRIVATE account's profile is *locked* for anyone who is not the owner, a moderator/admin or an ACCEPTED follower:
  see [Get User Profile](#get-user-profile) and [Follow User](#follow-user).
- Photo URLs: in public bucket mode a photo URL is a plain bucket URL. The API never returns it to a caller who may
  not see the vehicle, but anyone who already has the URL can still load the object. `UPLOAD_S3_READ_MODE=signed`
  (short-lived signed read URLs) is the real fix.

---

## Shared Contract Files

All request/response shapes are defined in TypeScript + Zod:

### `web/src/lib/contracts/vehicle-contracts.ts`

Export Vehicle-related schemas and types for vehicle CRUD operations.

**Example Schemas:**
- `createVehicleRequestSchema`: Validates POST /api/vehicles body
- `updateVehicleRequestSchema`: Validates PATCH /api/vehicles/:id body
- `vehicleResponseSchema`: Shape of successful vehicle responses

### `web/src/lib/contracts/report-contracts.ts`

Export Report-related schemas for user reports and moderation workflows.

**Example Schemas:**
- `createReportRequestSchema`: Validates POST /api/reports body
- `updateReportStatusRequestSchema`: Validates PATCH /api/reports/:id body
- `listReportsQuerySchema`: Validates GET /api/reports query parameters
- `reportStatusSchema`: Enum of `PENDING | REVIEWING | RESOLVED | REJECTED`

### `web/src/lib/contracts/user-contracts.ts`

Export User-related schemas for profile and follow workflows.

**Example Schemas:**
- `userIdParamsSchema`: Validates `/api/users/:id` path parameters
- `userProfileResponseSchema`: Shape of successful profile responses
- `followMutationResponseSchema`: Shape of follow and unfollow responses (`{ following, status }`)
- `followRequestActionSchema`, `followRequestsQuerySchema`, `followerIdParamsSchema`: owner-side follow management

### `web/src/lib/contracts/api-contracts.ts`

Export shared error contract and common response shapes.

### Error helpers (`web/src/lib/api-errors.ts`)

Every error response is `{ error: string, details?: unknown }`. New routes must build it with the shared helpers instead of an inline
`NextResponse.json({ error })`: `apiError(message, status, { details?, headers? })`, `validationError(message, zodError)` for a failed
zod parse (400, `details` is zod `flatten()`), `parseJsonBody(request)` to read the body (bad JSON becomes `null`, so schema
validation answers 400 and never a 500) and `hasPrismaCode(error, "P2002" | "P2025")` to map unique-key races and vanished
rows to 409/404. Add a route test for each such mapping.

---

## Endpoint Index

Every route file under `web/src/app/api` (verified against the handlers on `development`). "Auth" is the session requirement; rate limits are per the handler's `rateLimit(...)` call.

| Method | Path | Auth | Rate limit | Route file |
|---|---|---|---|---|
| GET, POST | `/api/auth/[...nextauth]` (NextAuth: signin, session, csrf, signout) | n/a | n/a | `auth/[...nextauth]/route.ts` |
| POST | `/api/auth/register` | None | 10 / hour / IP | `auth/register/route.ts` |
| POST | `/api/auth/password/forgot` | None | 10 / hour / IP, 3 / hour / email | `auth/password/forgot/route.ts` |
| POST | `/api/auth/password/reset` | None (token) | 20 / hour / IP | `auth/password/reset/route.ts` |
| POST | `/api/auth/verify/send` | Required | 3 / hour / user | `auth/verify/send/route.ts` |
| POST | `/api/auth/verify/confirm` | None (token) | 30 / hour / IP | `auth/verify/confirm/route.ts` |
| POST | `/api/mobile/auth/login` | None | sign-in throttle (429, `Retry-After: 900`) | `mobile/auth/login/route.ts` |
| POST | `/api/mobile/auth/refresh` | None (refresh token) | 120 / 15 min / IP | `mobile/auth/refresh/route.ts` |
| POST | `/api/mobile/auth/logout` | None (refresh token) | none | `mobile/auth/logout/route.ts` |
| GET, PATCH | `/api/account` | Required | none | `account/route.ts` |
| POST | `/api/account/password` | Required | 5 / 15 min / user | `account/password/route.ts` |
| POST | `/api/account/avatar/upload-url` | Required | 20 / hour / user | `account/avatar/upload-url/route.ts` |
| POST | `/api/account/avatar/finalize` | Required | none | `account/avatar/finalize/route.ts` |
| GET | `/api/account/deleted-vehicles` | Required | none | `account/deleted-vehicles/route.ts` |
| GET | `/api/account/reports` | Required | none | `account/reports/route.ts` |
| GET | `/api/feed` | Required (401 no/invalid session, 403 suspended) | none | `feed/route.ts` |
| GET | `/api/users` | Optional | 120 / min / IP | `users/route.ts` |
| GET | `/api/users/:id` | Optional | none | `users/[id]/route.ts` |
| POST, DELETE | `/api/users/:id/follow` | Required | 60 / min / user | `users/[id]/follow/route.ts` |
| GET | `/api/account/follow-requests` | Required | none | `account/follow-requests/route.ts` |
| PATCH | `/api/account/follow-requests/:followerId` | Required | 60 / min / user | `account/follow-requests/[followerId]/route.ts` |
| DELETE | `/api/account/followers/:followerId` | Required | 60 / min / user | `account/followers/[followerId]/route.ts` |
| GET | `/api/vehicles` | Optional (viewer-aware list) | none | `vehicles/route.ts` |
| POST | `/api/vehicles` | Required | none | `vehicles/route.ts` |
| GET | `/api/vehicles/:id` | Optional | none | `vehicles/[id]/route.ts` |
| PATCH, DELETE | `/api/vehicles/:id` | Owner / Moderator / Admin | none | `vehicles/[id]/route.ts` |
| POST | `/api/vehicles/:id/restore` | Owner / Moderator / Admin | none | `vehicles/[id]/restore/route.ts` |
| POST | `/api/vehicles/:id/events` | Owner / Moderator / Admin | none | `vehicles/[id]/events/route.ts` |
| PATCH, DELETE | `/api/vehicles/:id/events/:eventId` | Owner / Moderator / Admin | none | `vehicles/[id]/events/[eventId]/route.ts` |
| POST | `/api/vehicles/:id/photos/upload-url` | Owner / Moderator / Admin | none | `vehicles/[id]/photos/upload-url/route.ts` |
| POST | `/api/vehicles/:id/photos/finalize` | Owner / Moderator / Admin | none | `vehicles/[id]/photos/finalize/route.ts` |
| PATCH, DELETE | `/api/vehicles/:id/photos/:photoId` | Owner / Moderator / Admin | none | `vehicles/[id]/photos/[photoId]/route.ts` |
| GET, POST | `/api/reports` | GET Moderator/Admin; POST Required | POST 5 / 15 min / user | `reports/route.ts` |
| PATCH | `/api/reports/:id` | Moderator / Admin | none | `reports/[id]/route.ts` |
| POST | `/api/moderation/content` | Moderator / Admin | none | `moderation/content/route.ts` |
| PATCH | `/api/moderation/users/:id` | Moderator / Admin | none | `moderation/users/[id]/route.ts` |
| GET | `/api/moderation/log` | Moderator / Admin | none | `moderation/log/route.ts` |
| GET | `/api/health` | None | none | `health/route.ts:9-16` |

All "Required" endpoints accept either the web session cookie or `Authorization: Bearer <accessToken>` (see `web/src/lib/api-auth.ts`, `web/src/lib/mobile-tokens.ts`). Responses for `429` carry `Retry-After`.

---

## User Endpoints

### Search People

```
GET /api/users?q=ann&page=1&pageSize=20
Authorization: Optional (moderators/admins get extra fields and reach)
```

Query validated by `userSearchQuerySchema` (`web/src/lib/contracts/user-contracts.ts`): `q` required, 2-100 characters after trimming; `page` >= 1 (default 1); `pageSize` 1-50 (default 20). `q` is matched as a case-insensitive substring of the user's name (`ILIKE`, with `%`, `_` and `\` escaped, backed by the `User_name_trgm_idx` trigram index). Prefix matches come first, then name ascending, then id. Logic lives in `web/src/lib/user-search.ts` and is shared with the web People search (`/vehicles?type=people&q=...`).

**Response (200 OK)** (`userSearchWireSchema`, `web/src/lib/contracts/response-schemas.ts`):
```json
{
  "items": [
    {
      "id": "string",
      "name": "string or null",
      "image": "string or null",
      "bio": "string or null (first 160 characters)",
      "vehicleCount": 0,
      "followerCount": 0
    }
  ],
  "pagination": { "page": 1, "pageSize": 20, "total": 0, "totalPages": 0 }
}
```

`vehicleCount` counts the person's non-deleted, PUBLIC, non-hidden vehicles that the caller may see (see
[Read visibility](#read-visibility-publicprivate-profiles)): a private account is still listed, with `vehicleCount: 0`
unless the caller is the owner, a moderator/admin or an ACCEPTED follower. `followerCount` counts ACCEPTED follows
only. A suspended caller is treated as signed out here. Suspended accounts are excluded. Email, role and ban reason are never returned to regular viewers. For a signed-in, non-suspended moderator or admin, suspended accounts are included (item has `"banned": true`), `q` also matches the email address, and every item has `"email": "string"`.

**Error Cases**:
- `400`: `{ error: "Invalid query parameters", details }` (missing or too short/long `q`, bad paging)
- `429`: Too many requests (`Retry-After` set)

### Get User Profile

```
GET /api/users/:id
Authorization: Optional (viewer-aware)
```

**Response (200 OK)**:
```json
{
  "user": {
    "id": "string",
    "name": "string or null",
    "email": "string or null",
    "image": "string or null",
    "profile": "json or null",
    "profileVisibility": "PUBLIC | PRIVATE"
  },
  "stats": {
    "vehicleCount": 0,
    "followerCount": 0,
    "followingCount": 0
  },
  "relationship": {
    "isSelf": false,
    "isFollowing": false,
    "followStatus": "NONE | PENDING | ACCEPTED"
  },
  "locked": false,
  "vehicles": []
}
```

`vehicles` and `stats.vehicleCount`: the owner and moderators/admins get every non-deleted vehicle of the profile
(including PRIVATE and hidden ones, with full event/photo counts); everyone else gets the listed vehicles they may see
(see [Read visibility](#read-visibility-publicprivate-profiles)), which for a PRIVATE account is none unless they have
an ACCEPTED follow. `followerCount` / `followingCount` count ACCEPTED follows only, and `isFollowing` is `true` only
for an ACCEPTED follow (a pending request reads as `false`). `relationship.followStatus` is the full state of the
caller's follow of this account (`NONE` when signed out or on your own profile).

`profileVisibility` and `locked` are additive (old clients ignore them). `locked` is `true` when the account is
`PRIVATE` and the caller is not the owner, a moderator/admin or an ACCEPTED follower (signed-out visitors, strangers
and PENDING requesters). A locked profile still returns `name`, `image`, `profile` (bio), `profileVisibility`,
`stats.followerCount` and `stats.followingCount`, but `vehicles` is `[]` and `stats.vehicleCount` is `0` (the field is
kept, always `0`, so old clients do not break; show the lock state from `locked`, not from the count). Email rules are
unchanged. The web page for a private account is never indexed (`noindex`).

**Error Cases**:
- `400`: Invalid user id
- `404 Not Found`: User does not exist

### Follow User

```
POST /api/users/:id/follow
DELETE /api/users/:id/follow
Authorization: Required
Rate limit: 60 / min / user (429 + Retry-After)
```

`POST` on a `PUBLIC` account creates an `ACCEPTED` follow; on a `PRIVATE` account it creates a `PENDING` request that
needs the owner's approval and grants no access. It is idempotent: an existing follow (PENDING or ACCEPTED) is
returned unchanged with `200` and is never downgraded or re-opened. `following` is `true` only for `ACCEPTED`.

**Response (200 OK)**:
```json
{ "following": true, "status": "ACCEPTED" }
```
```json
{ "following": false, "status": "PENDING" }
```

`DELETE` removes the follow whether it is ACCEPTED (unfollow) or PENDING (cancel request). Idempotent, always:
```json
{ "following": false, "status": null }
```

**Error Cases**:
- `400`: Invalid user id or self-follow/self-unfollow attempt
- `401 Unauthorized`: Not authenticated
- `404 Not Found`: Target user does not exist
- `429`: Too many requests

### Follow requests and followers (owner only)

All three endpoints act on the **signed-in user's own** followers; the account is never in the URL, so nobody can act
on someone else's requests (an attempt simply finds nothing: `404`). `401` without a session.

```
GET /api/account/follow-requests?page=1&pageSize=20
```
PENDING requests to me, newest first (`createdAt desc`, `followerId desc`). `pageSize` max 50, default 20. Suspended
requesters are excluded from `items` and `pendingCount`. `pendingCount` equals `pagination.total` (use it for badges).
```json
{
  "items": [{ "followerId": "string", "name": "string or null", "image": "string or null", "createdAt": "ISO-8601" }],
  "pagination": { "page": 1, "pageSize": 20, "total": 1, "totalPages": 1 },
  "pendingCount": 1
}
```
`400 { error: "Invalid query parameters" }` for bad paging.

```
PATCH /api/account/follow-requests/:followerId
{ "action": "accept" | "decline" }
```
`accept` sets the follow to ACCEPTED (access to the account's PUBLIC vehicles starts immediately, PRIVATE vehicles stay
owner-only); `decline` deletes the request (the requester may ask again). Response `200 { "ok": true }`. `400` bad
body, `404 { error: "Follow request not found" }` when there is no PENDING request from that user to me, `429`
(60 / min / user).

```
DELETE /api/account/followers/:followerId
```
Removes an ACCEPTED follower; access ends immediately. Response `200 { "ok": true }`. `404 { error: "Follower not
found" }` when that user is not an ACCEPTED follower (a merely PENDING requester is not), `429` (60 / min / user).

### Account visibility

`PATCH /api/account { "profileVisibility": "PUBLIC" | "PRIVATE" }` (see below; `GET /api/account` returns it as
`user.profileVisibility`). Switching `PRIVATE` -> `PUBLIC` accepts every PENDING request in the same transaction;
`PUBLIC` -> `PRIVATE` leaves existing followers ACCEPTED. Default for every account is `PUBLIC`.

## Authentication

### Session Structure

Once authenticated, the user session is available server-side and includes:

```typescript
interface Session {
  user: {
    id: string;              // User ID (cuid)
    email?: string | null;   // Own email
    name?: string | null;    // User name
    role: "USER" | "MODERATOR" | "ADMIN";  // UI hint only, refreshed from the DB every 5 minutes
  };
  expires: string;           // ISO timestamp
}
```

`role` in the session is a **UI hint**. Every API route re-reads the role from the database before authorizing.

**Mobile Note**: Web sessions are NextAuth JWTs carried in an HTTP-only cookie. Mobile uses the Bearer flow described in [Mobile Authentication](#mobile-authentication) (`/api/mobile/auth/*`, `Authorization: Bearer <accessToken>`).

---

## Vehicle Endpoints

### List Vehicles

```
GET /api/vehicles?page=1&pageSize=20&q=...&sort=...
Authorization: Optional (viewer-aware)
```

Returns the listed vehicles the caller may see ([Read visibility](#read-visibility-publicprivate-profiles)). Signed out:
PUBLIC vehicles of PUBLIC accounts. Signed in: also PUBLIC vehicles of private accounts the caller owns or follows
(ACCEPTED). Moderators/admins: every PUBLIC, non-hidden, non-deleted vehicle. The full-text search (`q`) applies the same
rule. Old clients that send no session keep getting the public list.

Query validated by `vehicleListQuerySchema` (`web/src/lib/contracts/vehicle-contracts.ts`): `page` >= 1 (default 1), `pageSize` 1-50 (default 20), plus the filters listed under "Account, recovery and discovery". `200` returns `{ items, pagination }` from `listPublicVehicles` (`web/src/lib/vehicle-queries.ts`). Each item is a vehicle row plus `createdBy: { id, name }` and `_count: { photos, events }` (`vehicleSummaryWireSchema`, `web/src/lib/contracts/response-schemas.ts:70`); `pagination` is `{ page, pageSize, total, totalPages }` (`paginationWireSchema`, `response-schemas.ts:10`). Pagination is page-based; there is no cursor. `400 { error: "Invalid query parameters" }` on bad input.

### Create Vehicle

```
POST /api/vehicles
Content-Type: application/json
Authorization: Required (User role)
```

**Request Body** (from `createVehicleRequestSchema`):
```json
{
  "uniqueIdentifier": "string (required, 1+ chars, globally unique)",
  "licensePlate": "string or null (globally unique if provided)",
  "manufacturer": "string (required)",
  "model": "string (required)",
  "year": "number (required, 1886–2100)",
  "description": "string or null",
  "visibility": "PUBLIC | PRIVATE (optional, default: PUBLIC when omitted; invalid values return 400 with details)"
}
```

**Response (201 Created)**: wrapped as `{ "vehicle": { ... } }` (`web/src/app/api/vehicles/route.ts:61`). Fields per `vehicleSummaryWireSchema` (`web/src/lib/contracts/response-schemas.ts:70-72`, strict, so no extra fields and no email):
```json
{
  "id": "string",
  "uniqueIdentifier": "string",
  "licensePlate": "string or null",
  "manufacturer": "string",
  "model": "string",
  "year": "number",
  "description": "string or null",
  "attributes": "unknown (JSON)",
  "visibility": "PUBLIC | PRIVATE",
  "deletedAt": "ISO datetime or null",
  "deletedById": "string or null",
  "hiddenAt": "ISO datetime or null",
  "createdAt": "ISO datetime",
  "updatedAt": "ISO datetime",
  "createdByUserId": "string",
  "createdBy": { "id": "string", "name": "string or null" },
  "_count": { "photos": 0, "events": 0 }
}
```

**Error Cases**:
- `400`: Missing required fields or validation failure
- `409 Conflict`: `uniqueIdentifier` or `licensePlate` already exists
- `401 Unauthorized`: Not authenticated

---

### Get Vehicle Detail

```
GET /api/vehicles/:id
Authorization: Optional (Permissions enforced)
```

**Response (200 OK)**: `{ "vehicle": { ... } }` (`vehicleDetailResponseWireSchema`, `web/src/lib/contracts/response-schemas.ts:74-87`, strict). Same fields as the create response, except `_count` is replaced by `events` and `photos` arrays:
```json
{
  "...": "all vehicle fields from Create Vehicle except _count, including createdBy { id, name }",
  "events": [
    { "id": "string", "vehicleId": "string", "userId": "string",
      "type": "CREATED | OWNERSHIP_CHANGE | SERVICE | ACCIDENT | MODIFICATION | INSPECTION | NOTE",
      "title": "string", "details": "string or null", "occurredAt": "ISO datetime or null",
      "sourceUrl": "string or null", "hiddenAt": "ISO datetime or null",
      "createdAt": "ISO datetime", "updatedAt": "ISO datetime" }
  ],
  "photos": [
    { "id": "string", "vehicleId": "string", "userId": "string",
      "uploader": { "id": "string", "name": "string or null" },
      "storageKey": "string",
      "url": "string (URL)", "caption": "string or null", "hiddenAt": "ISO datetime or null",
      "createdAt": "ISO datetime" }
  ]
}
```

**Error Cases**:
- `404 Not Found`: Vehicle not found, or the caller may not see it (PRIVATE / hidden / deleted vehicle, or a PUBLIC
  vehicle of a private account the caller does not follow with an ACCEPTED follow). Same body as a missing vehicle.
- `500 Internal Server Error`: Database error

---

### Update Vehicle

```
PATCH /api/vehicles/:id
Content-Type: application/json
Authorization: Required (Owner | Moderator | Admin)
```

**Request Body** (from `updateVehicleRequestSchema`, all fields optional):
```json
{
  "uniqueIdentifier": "string (optional)",
  "licensePlate": "string or null (optional)",
  "manufacturer": "string (optional)",
  "model": "string (optional)",
  "year": "number (optional)",
  "description": "string or null (optional)",
  "visibility": "PUBLIC | PRIVATE (optional)"
}
```

**Response (200 OK)**: Same vehicle shape as GET /api/vehicles/:id

**Error Cases**:
- `400`: Validation failure
- `401 Unauthorized`: Not authenticated
- `403 Forbidden`: Not owner, moderator, or admin
- `404 Not Found`: Vehicle not found, or one the caller may not see ([Read visibility](#read-visibility-publicprivate-profiles))
- `409 Conflict`: Duplicate `uniqueIdentifier` or `licensePlate`

---

### Delete Vehicle

```
DELETE /api/vehicles/:id        (SOFT delete: sets deletedAt; 404 afterwards for non-moderators)
POST   /api/vehicles/:id/restore  (owner undoes own deletion; moderators undo any) -> 200 { restored: true }
Authorization: Required (Owner | Moderator | Admin)
```

**Response (204 No Content)**: Empty body

**Error Cases**:
- `401 Unauthorized`: Not authenticated
- `403 Forbidden`: Not owner, moderator, or admin
- `404 Not Found`: Vehicle not found, or one the caller may not see ([Read visibility](#read-visibility-publicprivate-profiles))
- `500 Internal Server Error`: Database error during cascade delete

---

## Timeline Event Endpoints

Permission for all event and photo writes: vehicle owner, moderator, or admin.

| Method | Path | Notes |
|---|---|---|
| POST | `/api/vehicles/:id/events` | Body: `type` (`CREATED`, `OWNERSHIP_CHANGE`, `SERVICE`, `ACCIDENT`, `MODIFICATION`, `INSPECTION`, `NOTE`), `title` (2-140 chars), optional nullable `details` (max 5000), `sourceUrl` (http/https only), `occurredAt` (full ISO datetime, e.g. `2024-02-02T10:00:00.000Z`). `201 { event }`; `400 { error: "Invalid event data", details }` |
| PATCH | `/api/vehicles/:id/events/:eventId` | Any subset of the create fields (at least one; `details`, `occurredAt`, `sourceUrl` accept `null` to clear). `200 { event }`; `404` if the event is not found |
| DELETE | `/api/vehicles/:id/events/:eventId` | `204`; `404` if the event is not found |

`event` is `eventWireSchema` (`response-schemas.ts:40`): `id, vehicleId, userId, type, title, details, occurredAt, sourceUrl, hiddenAt, createdAt, updatedAt`. There is no separate list endpoint for events or photos; both are returned inside `GET /api/vehicles/:id`.

Events in `GET /api/vehicles/:id` are ordered by `occurredAt` (newest first, undated last), then `createdAt`.

---

## Photo Endpoints

Upload flow: **upload-url -> PUT to storage -> finalize**.

### 1. Request upload URL
```
POST /api/vehicles/:id/photos/upload-url
{ "fileName": "front.jpg", "fileType": "image/jpeg", "fileSize": 123456 }
```
Allowed types: `image/jpeg`, `image/png`, `image/webp`. Max 10 MB. Response (200): `{ uploadUrl, storageKey, publicUrl, expiresInSeconds (300), maxBytes }`. Errors: `400` invalid body, unsupported type or file too large; `503` if upload storage is not configured. In `UPLOAD_S3_READ_MODE=signed`, `publicUrl` is a presigned read URL (informational; use `storageKey` to finalize).

### 2. Upload the file
`PUT <uploadUrl>` with the raw bytes. The request **must** send `Content-Type` equal to `fileType`, and the body length must equal `fileSize`, otherwise storage rejects it (403). The URL expires after 5 minutes; request a new one to retry.

### 3. Finalize
```
POST /api/vehicles/:id/photos/finalize
{ "storageKey": "<from step 1>", "caption": "optional" }
```
`201 { photo }` (same photo shape as in vehicle detail, including `uploader`). `400` if the key was not issued to this user for this vehicle, the object is missing, or it violates size/type rules. `409` if already finalized.

### Edit caption / delete
```
PATCH  /api/vehicles/:id/photos/:photoId   { "caption": "string | null" }   -> 200 { photo }  (includes `uploader`)
DELETE /api/vehicles/:id/photos/:photoId                                    -> 204
```
`uploader` is `{ id, name }` only (never email), the same public reference as `createdBy`; `userId` is kept for backward compatibility. Name is shown even for a banned uploader, as for `createdBy`. `404` if the photo does not belong to the vehicle in the URL. Delete also removes the stored object (best effort).

---

## Report Endpoints

### Create Report

Rules: 5 reports per 15 minutes per user (`429` with `Retry-After`); one open (`PENDING`/`REVIEWING`) report per user per vehicle (`409`); reporting a vehicle the caller cannot view (private, not owner/moderator/admin) returns `404`.

```
POST /api/reports
Content-Type: application/json
Authorization: Required (User role)
```

**Request Body** (from `createReportRequestSchema`):
```json
{
  "vehicleId": "string (uuid, must exist)",
  "reason": "string (required, 5–2000 chars)"
}
```

**Response (201 Created)**: wrapped as `{ "report": { ... } }` (`web/src/app/api/reports/route.ts:96`). Fields per `reportWireSchema` (`web/src/lib/contracts/response-schemas.ts:100-115`, strict):
```json
{
  "id": "string",
  "vehicleId": "string",
  "createdById": "string",
  "moderatedById": "string or null",
  "moderatedAt": "ISO datetime or null",
  "reason": "string",
  "status": "PENDING | REVIEWING | RESOLVED | REJECTED",
  "createdAt": "ISO datetime",
  "updatedAt": "ISO datetime",
  "vehicle": { "id": "string", "uniqueIdentifier": "string", "manufacturer": "string", "model": "string", "year": 2020 },
  "createdBy": { "id": "string", "name": "string or null" },
  "moderatedBy": "{ id, name } or null (optional key)"
}
```

**Error Cases**:
- `400`: Missing/invalid fields or validation failure
- `401 Unauthorized`: Not authenticated
- `404 Not Found`: Vehicle does not exist

---

### List Reports (Moderator Queue)

```
GET /api/reports?status=PENDING&page=1&pageSize=10
Authorization: Required (Moderator | Admin role)
```

**Query Parameters** (from `listReportsQuerySchema`):
- `status`: Optional, one of `PENDING | REVIEWING | RESOLVED | REJECTED`
- `page`: Optional, minimum 1 (default: 1)
- `pageSize`: Optional, 1–50 (default: 10)

**Response (200 OK)** (`reportListWireSchema`, `web/src/lib/contracts/response-schemas.ts:117-119`): `{ "items": [ <report as in Create Report> ], "pagination": { "page": 1, "pageSize": 10, "total": 42, "totalPages": 5 } }`

**Error Cases**:
- `401 Unauthorized`: Not authenticated
- `403 Forbidden`: User role is not Moderator or Admin
- `400`: Invalid query parameters

---

### List My Reports

```
GET /api/account/reports?page=1&pageSize=20&status=PENDING
Authorization: Required (session cookie or Bearer; 401 signed out, 403 suspended)
```

The signed-in user's own reports, newest first (`createdAt desc`, `id desc`). Route: `web/src/app/api/account/reports/route.ts`. No rate limit (like the other session-gated GETs).

**Query Parameters** (`listReportsQuerySchema`, same offset pagination as `GET /api/reports` and `GET /api/vehicles`): `page` (default 1), `pageSize` (1-50, default 20), optional `status`. Invalid values return `400`.

**Response (200 OK)** (`ownReportListWireSchema`, strict, `web/src/lib/contracts/response-schemas.ts`):

```json
{
  "items": [
    {
      "id": "cl...",
      "vehicleId": "cl...",
      "vehicle": { "id": "cl...", "manufacturer": "Austin", "model": "A40", "year": 1960 },
      "reason": "Looks fake to me",
      "status": "PENDING",
      "createdAt": "2026-01-02T00:00:00.000Z",
      "moderatedAt": null
    }
  ],
  "pagination": { "page": 1, "pageSize": 20, "total": 1, "totalPages": 1 }
}
```

Privacy rules: the moderator's identity is never returned (only `moderatedAt`). `vehicle` is `null` when the caller can no longer view the vehicle (soft-deleted, hidden by moderation, or private and not theirs); `vehicleId` is always present.

---

### Update Report Status

```
PATCH /api/reports/:id
Content-Type: application/json
Authorization: Required (Moderator | Admin role)
```

**Request Body** (from `updateReportStatusRequestSchema`):
```json
{
  "status": "REVIEWING | RESOLVED | REJECTED (required)"
}
```

**Workflow (enforced server-side)**: `PENDING -> REVIEWING -> RESOLVED | REJECTED`. `RESOLVED` and `REJECTED` are terminal. Any other transition returns `409`.

**Response (200 OK)**: `{ "report": { id, vehicleId, reason, status, createdById, moderatedById, moderatedAt, createdAt, updatedAt, vehicle, createdBy: { id, name }, moderatedBy: { id, name } } }` (`reportResponseWireSchema`, `response-schemas.ts:121`)

**Error Cases**:
- `400`: Invalid or missing `status`
- `401 Unauthorized`: Not authenticated
- `403 Forbidden`: User role is not Moderator or Admin
- `404 Not Found`: Report does not exist
- `409 Conflict`: Invalid transition, or another moderator changed the status first (refresh and retry)

---

## Authentication Endpoints

### Register

```
POST /api/auth/register
Content-Type: application/json
Authorization: None
```

**Request Body**: `{ "name": "string (2-100)", "email": "valid email (lowercased)", "password": "string (8-128)" }`

**Response (201 Created)**: `{ "user": { id, name, email, createdAt } }` (no session is issued; sign in afterwards). A verification email is sent best effort.

**Error Cases**: `400` validation (with `details`), `409` email already registered, `429` more than 10 attempts per hour per IP.

---

### Web Login

Handled by NextAuth at `/api/auth/[...nextauth]` (credentials provider, cookie session). Mobile clients must not use it; see below.

---

### Mobile Authentication

Access token: JWT valid 15 minutes. Refresh token: single-use, rotating, valid 30 days (family capped at 180 days). Source: `web/src/lib/mobile-tokens.ts`.

```
POST /api/mobile/auth/login    { email, password, deviceName? (<=80) }
  -> 200 { accessToken, accessTokenExpiresAt, refreshToken, refreshTokenExpiresAt }   (Cache-Control: no-store)
  -> 400 invalid body | 401 invalid email or password | 429 too many attempts (Retry-After: 900)

POST /api/mobile/auth/refresh  { refreshToken (20-200 chars) }
  -> 200 same pair shape (old refresh token is consumed)
  -> 400 invalid body | 401 unknown/expired/revoked/replayed token ("Session expired. Please sign in again.") | 429

POST /api/mobile/auth/logout   { refreshToken }
  -> 204 (idempotent: unknown tokens also return 204) | 400 invalid body
```

Send `Authorization: Bearer <accessToken>` on every other request. On `401`, refresh once and retry; if refresh returns `401`, sign the user out.

---

### Account endpoints

Source: `web/src/app/api/account/**`. All require a session.

| Request | Success | Errors |
|---|---|---|
| `GET /api/account` | `200 { user: { id, name, email, image, bio, emailVerified, profileVisibility } }` | `401` |
| `PATCH /api/account` `{ name?, bio?, image?, profileVisibility? }` | `200` (same body as GET) | `400` invalid data, `401` |
| `GET /api/account/follow-requests` | `200 { items, pagination, pendingCount }` | `400`, `401` |
| `PATCH /api/account/follow-requests/:followerId` `{ action: "accept" \| "decline" }` | `200 { ok: true }` | `400`, `401`, `404`, `429` |
| `DELETE /api/account/followers/:followerId` | `200 { ok: true }` | `401`, `404`, `429` |
| `POST /api/account/password` `{ currentPassword, newPassword }` | `200` | `400`, `401`, `403` wrong password, `429` (5 per 15 min) |
| `POST /api/account/avatar/upload-url` `{ fileType, fileSize }` | `200 { uploadUrl, storageKey }` | `400`, `401`, `429` (20 per hour) |
| `POST /api/account/avatar/finalize` `{ storageKey }` | `200 { image }` | `400`, `401` |
| `GET /api/account/deleted-vehicles` | `200 { items: [{ id, manufacturer, model, year, uniqueIdentifier, deletedAt, restorable, purgeOn }] }` | `401` |

`restorable` is false when a moderator removed the vehicle; `purgeOn` is `deletedAt` + 30 days.

---

### Get Current Session

```
GET /api/auth/session
Authorization: Optional
```

**Response (200 OK)**:
```json
{
  "user": {
    "id": "string",
    "email": "string",
    "name": "string or null",
    "role": "USER | MODERATOR | ADMIN"
  },
  "expires": "ISO datetime"
}
```

---

## Health Endpoint

`GET /api/health` - public liveness/readiness probe. No auth, no secrets, never cached (`Cache-Control: no-store`).
The proxy mutation guard only applies to non-GET methods, so it does not affect this route.

- `200` `{ "status": "ok", "rateLimit": { "store": "memory" | "postgres" | "custom", "breaker": "closed" | "open" | "half-open" | null, "degraded": false } }` when the database answers a trivial query (`SELECT 1`).
  - `store` is the active rate-limit store; `"custom"` means a store injected via `setRateLimitStore` or an unresolvable env value.
  - `breaker` is `null` for the memory store.
  - `degraded` is `true` only when `breaker` is `"open"`. An open breaker never changes the HTTP status (requests fall back to memory counters).
  - Source: `web/src/app/api/health/route.ts:14-18` (accessor `getRateLimitBreakerStatus()` in `web/src/lib/rate-limit.ts:83`, read-only).
- `503` `{ "status": "unavailable" }` when the query fails. No error details are returned and no `rateLimit` field is included.

---

## Mobile Implementation Guidelines

### Token Handling

1. **Login Flow**: POST to `/api/mobile/auth/login` with `{ email, password }`
2. **Token Storage**: Store both tokens securely (e.g., Expo SecureStore)
3. **Request Headers**: Add `Authorization: Bearer <accessToken>` to all requests
4. **Token Refresh**: POST the refresh token to `/api/mobile/auth/refresh` when the access token expires (15 min); the refresh token is single-use, so store the new pair
5. **Logout**: POST the refresh token to `/api/mobile/auth/logout`

### Error Handling

All error responses follow this structure:
```json
{
  "error": "Human-readable message",
  "details": {
    "field1": ["Error for field1"],
    "field2": ["Error for field2"]
  }
}
```

Use `details` to populate form-level validation errors.

### Pagination

Implement cursor-based or offset-based pagination per endpoint spec:
- **Offset**: `page` and `pageSize` (used in GET /api/reports)
- Parse `totalPages` from response to know when to disable "Next" button

### Optimistic UI

For vehicle updates and report status changes, consider:
1. **Optimistic update**: Update local state immediately
2. **API call**: Send PATCH/POST in background
3. **Revert on error**: Restore previous state if API fails

### Shared Contracts

Mobile should **mirror** the Zod schemas from `web/src/lib/contracts/` using equivalent TypeScript types:

**Example** (web):
```typescript
export const createVehicleRequestSchema = z.object({
  uniqueIdentifier: z.string().min(1),
  licensePlate: z.string().nullable(),
  manufacturer: z.string(),
  model: z.string(),
  year: z.number(),
  description: z.string().nullable(),
  visibility: z.enum(["PUBLIC", "PRIVATE"]),
});
```

**Mobile equivalent** (TypeScript interface):
```typescript
interface CreateVehicleRequest {
  uniqueIdentifier: string;
  licensePlate: string | null;
  manufacturer: string;
  model: string;
  year: number;
  description: string | null;
  visibility: "PUBLIC" | "PRIVATE";
}
```

---

## HTTP Status Codes

| Code | Meaning | Typical Cause |
|------|---------|---------------|
| 200  | OK | Successful GET or PATCH |
| 201  | Created | Successful POST |
| 204  | No Content | Successful DELETE |
| 400  | Bad Request | Validation error, missing required fields |
| 401  | Unauthorized | Missing or invalid authentication |
| 403  | Forbidden | User lacks permission (not owner/mod/admin) |
| 404  | Not Found | Resource does not exist |
| 409  | Conflict | Unique constraint violation (duplicate identifier/plate) |
| 429  | Too Many Requests | Rate limit hit; honor the `Retry-After` header (seconds) |
| 500  | Internal Server Error | Unhandled backend error |

---

## Timeline & Feature Parity

### Phase 1: Core Flows (MVP Parity with Web)
- ✅ Vehicle CRUD (Create, Read, Update, Delete)
- ✅ User authentication (Login, Register, Session)
- ✅ User vehicle listing (browse/search)
- ✅ Vehicle detail with timeline and photos
- ✅ User report submission
- ✅ Moderator queue and status update (if moderator role)

### Phase 2: Advanced Features (Post-MVP)
- ( ) Vehicle photo upload (MinIO integration)
- ( ) Timeline event creation
- ( ) Advanced search and filtering
- ( ) User profile and vehicle history
- ( ) Push notifications for report updates

---

## Testing Mobile Against API

### Quick Validation Checklist

1. **Create Vehicle**: POST /api/vehicles with valid payload → 201 with id
2. **Get Vehicle**: GET /api/vehicles/:id → 200 with full detail
3. **Update Vehicle**: PATCH /api/vehicles/:id with new data → 200
4. **Delete Vehicle**: DELETE /api/vehicles/:id → 204
5. **Create Report**: POST /api/reports → 201
6. **List Reports** (as moderator): GET /api/reports → 200 with items
7. **Update Report** (as moderator): PATCH /api/reports/:id → 200
8. **Auth**: Login flow → JWT token stored and used in subsequent requests
9. **Permission Checks**: Try PATCH/DELETE as non-owner → 403 Forbidden
10. **Validation**: POST with invalid data → 400 with details

---

## Notes

- All datetime fields are ISO 8601 format (UTC)
- UUIDs are returned as strings
- Nullable fields may be `null` or omitted depending on client preference
- Rate limits are in-process per handler (`web/src/lib/rate-limit.ts`); see the Endpoint Index for the numbers
- CORS is configured for web only; mobile uses Bearer token auth


## Account, recovery and discovery (P3)

```
GET   /api/account                               -> 200 { user: { id, name, email, image, bio } }
PATCH /api/account       { name?, bio?, image? }  -> 200 (image: http(s) URL, "" or null clears; changing it retires an uploaded avatar)
POST  /api/account/password { currentPassword, newPassword }   -> 200 | 403 wrong password | 429
POST  /api/account/avatar/upload-url { fileType, fileSize<=5MB } -> 200 { uploadUrl, storageKey }
POST  /api/account/avatar/finalize   { storageKey }             -> 200 { image }
POST  /api/auth/password/forgot { email }  -> always 200 { ok: true } (never reveals whether the address exists)
POST  /api/auth/password/reset  { token, password } -> 200 | 400 invalid/expired/used token
POST  /api/auth/verify/send                -> 200 | 409 already verified | 429   (authenticated)
POST  /api/auth/verify/confirm { token }   -> 200 { ok, alreadyVerified } | 400
GET   /api/feed ?page(1-100)&pageSize(1-50, default 20) -> 200 { items[{ kind: VEHICLE|EVENT|PHOTO, id, createdAt, actor{id,name}, vehicle{id,manufacturer,model,year}, EVENT: title,eventType; PHOTO: url,caption }], pagination, followingCount } | 400 | 401 | 403 suspended
```

Feed: activity of the people the caller follows with an ACCEPTED follow (PENDING requests are ignored, and
`followingCount` counts ACCEPTED follows only), restricted to vehicles the caller may see (see
[Read visibility](#read-visibility-publicprivate-profiles)), including events/photos a followed person added to someone
else's vehicle.

Vehicle list filters (`GET /api/vehicles`): `q` (full text over make, model, identifier, plate, description and timeline text,
ranked; partial words match), `sort` = `newest|oldest|year_desc|year_asc|name|relevance` (defaults to `relevance` with `q`),
`yearFrom`/`yearTo`, and attribute filters `color` (contains), `fuelType`, `transmission`, `bodyType`.

Vehicle `attributes` (create/update, `null` clears): `{ color?, fuelType?, transmission?, bodyType?, engineCc?, odometerKm? }`
with `fuelType` in `PETROL|DIESEL|HYBRID|ELECTRIC|LPG|OTHER`, `transmission` in `MANUAL|AUTOMATIC|OTHER`, `bodyType` in
`SEDAN|HATCHBACK|SUV|WAGON|COUPE|CONVERTIBLE|VAN|PICKUP|TRUCK|MOTORCYCLE|OTHER`. Unknown keys are rejected with 400.

Password reset signs out sessions issued before the reset (`401`), and reset/verification tokens are single use and stored hashed.

## Moderation safety (P3)

All endpoints require a moderator/admin session, return 403 otherwise, and write an append-only `ModerationLog` row in the same transaction.

```
POST  /api/moderation/content      { targetType: "VEHICLE"|"PHOTO"|"EVENT", targetId, hidden: boolean, reason (3-1000) } -> 200 { targetType, targetId, hidden } | 404 | 409 (already in that state)
PATCH /api/moderation/users/:id    { banned: boolean, reason? (required when banning) } -> 200 { userId, banned } | 403 | 404 | 409
GET   /api/moderation/log          ?action&targetType&targetId&page&pageSize(<=100) -> 200 { items[{ id, actor, action, targetType, targetId, reason, metadata, createdAt }], pagination }
```

- Hidden vehicles are visible only to their owner and moderators; hidden photos/events are removed from the vehicle payload for everyone who cannot manage the vehicle. Items carry `hiddenAt`.
- Soft-deleted vehicles are visible only to moderators (`deletedAt`, `deletedById` on the payload). Owner deletions are not audited; moderator deletions/restores are.
- Banned accounts cannot sign in and every protected API call returns `403 { "error": "Account suspended" }` immediately (the flag is read from the database, not the JWT). Moderators cannot ban themselves, admins, or other moderators (admins can ban moderators).
- Profile payloads include `bannedAt` and `role` only for moderator viewers.
- Report status changes are audited as `REPORT_REVIEWING|RESOLVED|REJECTED`.
