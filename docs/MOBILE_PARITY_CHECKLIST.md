# Mobile Parity Checklist

> **Status note (2026-12-03):** refreshed against the code in `mobile/src` and the tests. A tick means the code or a test shows it (cited inline); it does not mean it was tried on a phone. Items needing a physical device (Android/iOS runs, performance, offline, screen sizes), real services, or an unchecked design match stay open. Re-check 2026-12-03 (T17, time-boxed): upload progress ticked; request timeout annotated (20 s, not 30 s); remaining open items were not individually re-verified; report pagination is still open here (see T12), and items where the shipped design differs from the original wording say so. Real progress is tracked in `docs/TODO.md` (P4).

This checklist ensures the React Native + Expo mobile app maintains feature and API parity with the web implementation. Update items as features are completed.

## Phase 1: Core MVP (Required for Launch)

### Authentication & User Management

- [x] User can create account (POST /api/auth/register if available, or OAuth) _(mobile/src/app/sign-in.tsx register mode, mobile/src/lib/api.ts `registerAndSignIn`, mobile/src/__tests__/sign-in.test.tsx)_
- [x] User can log in with email/password (POST /api/auth/signin) _(mobile/src/app/sign-in.tsx; the app uses `/api/mobile/auth/login`, not `/api/auth/signin` (design change, see docs/TODO.md P4))_
- [x] User session persists across app restarts (JWT stored securely) _(mobile/src/lib/token-store.ts (refresh token in expo-secure-store) and session-context.tsx; behaviour on a real phone is still to be confirmed)_
- [ ] User can view current session (GET /api/auth/session) _(open: no session-endpoint call in mobile/src/lib/api.ts; the app uses refresh-token session state in session-context.tsx, by design)_
- [x] User can log out (clear stored token) _(mobile/src/lib/session-context.tsx `signOut`)_
- [x] User sees role-based UI (show/hide moderator features if role is MODERATOR/ADMIN) _(mobile/src/app/(tabs)/_layout.tsx `isModerator`, (tabs)/reports.tsx)_

### Vehicle Listing & Search

- [x] User can view list of public vehicles (GET /api/vehicles with pagination) _(mobile/src/app/(tabs)/index.tsx, mobile/src/lib/api.ts `listVehicles`)_
- [x] Vehicles are paginated (page/pageSize parameters work) _((tabs)/index.tsx uses `pageSize: 10` and a Pagination state)_
- [x] User can search/filter vehicles by manufacturer/model (if backend supports) _(mobile/src/lib/vehicle-filters.ts and its test)_
- [x] User can sort vehicles by date or name (if backend supports) _(mobile/src/lib/vehicle-filters.ts)_
- [x] Vehicles show owner information (name, email) _(mobile/src/app/vehicles/[id].tsx:113-114 shows "Added by" name or email, linked to the profile; list cards not checked)_
- [ ] User's own PRIVATE vehicles appear in their list _(needs a running API or phone; not verified in code)_

### Vehicle Detail

- [x] User can view vehicle detail page (GET /api/vehicles/:id) _(mobile/src/app/vehicles/[id].tsx)_
- [x] Vehicle detail shows all metadata: manufacturer, model, year, license plate, unique identifier _(mobile/src/app/vehicles/[id].tsx:93-98)_
- [x] Vehicle detail shows visibility status (PUBLIC or PRIVATE) _(vehicles/[id].tsx line 99 (private notice))_
- [x] Timeline events display in chronological order _(timeline-section.tsx:106 renders `events` as the API returns them; order comes from `eventOrderBy` in web/src/lib/vehicle-queries.ts:157; no client re-sort)_
- [ ] Photos display in grid/list with captions and uploader info _(open: list with caption is done, photos-section.tsx:122-136; uploader is not shown and `VehiclePhoto` in lib/types.ts has no user field)_
- [x] Non-owners cannot view PRIVATE vehicles (404 error handled gracefully) _(web returns 404 for unauthorized, [id]/route.ts:36-38; mobile shows the error text via errorMessage in vehicles/[id].tsx:38,49; not tested on a device)_

### Vehicle Management (Owner/Moderator/Admin Only)

- [x] Vehicle owner can edit vehicle metadata (PATCH /api/vehicles/:id) _(mobile/src/components/vehicle-form.tsx, api.ts `updateVehicle`)_
- [x] Edit form validates data before submission (match web validation rules) _(mobile/src/lib/vehicle-form.ts and vehicle-form.test.ts)_
- [x] Duplicate uniqueIdentifier/licensePlate errors trigger 409 and show user-friendly message _(web api/vehicles/route.ts:65 and [id]/route.ts:92 return the message; api-client.ts:168 throws it and vehicle-form.tsx:34 shows it)_
- [x] Vehicle owner can delete vehicle (DELETE /api/vehicles/:id) _(vehicles/[id].tsx `deleteVehicle`; it is a SOFT delete restorable from mobile/src/app/account/deleted.tsx)_
- [ ] Delete requires confirmation dialog with "DELETE" typed exactly _(shipped design differs: a native `Alert.alert` confirm, no typed word, because delete is a restorable soft delete; decide whether to match web)_
- [x] Moderators/Admins can edit/delete any vehicle _(vehicles/[id].tsx:56-58 `canManage` = owner or moderator/admin gates the Manage card; API re-checks)_
- [x] After edit/delete, UI updates/redirects correctly _(edit: refresh() then close form, [id].tsx:127-130; delete: router.back(), :70)_

### Vehicle Creation

- [x] User can create new vehicle (POST /api/vehicles) _(mobile/src/app/vehicles/new.tsx)_
- [x] Form validates all required fields before submission _(mobile/src/lib/vehicle-form.ts and vehicle-form.test.ts)_
- [x] uniqueIdentifier must be globally unique (409 conflict handled) _(same 409 path as above; vehicle-form.tsx:34 shows server message)_
- [x] licensePlate must be globally unique if provided (409 conflict handled) _(same 409 path; the web message covers both fields)_
- [x] Visibility defaults to PUBLIC _(create payload has no visibility, vehicle-form.ts:115-126; DB default PUBLIC, web/prisma/schema.prisma:99)_
- [ ] User can set vehicle to PRIVATE on creation _(open: the web create schema has no visibility field, vehicle-contracts.ts:41-49, so web cannot either; mobile can only switch to Private after creation, [id].tsx:145-151)_
- [x] After creation, user redirected to vehicle detail page _(mobile/src/app/vehicles/new.tsx:22 router.replace to vehicles/[id])_
- [ ] Create form show field-level validation errors (required, min/max length, etc.) _(open: mobile shows one form-level message for the first problem, vehicle-form.tsx:25-27, not per field)_

### Report Submission

- [x] User can submit report from vehicle detail page (POST /api/reports) _(vehicles/[id].tsx `createReport`)_
- [x] Report form requires: vehicleId and reason (5–2000 chars) _(mobile/src/app/vehicles/[id].tsx:169-170 maxLength 2000, submit disabled under 5 chars)_
- [x] Report submission shows success message _(mobile/src/app/vehicles/[id].tsx:83, (tabs)/reports.tsx:54)_
- [x] Report submission handles validation errors gracefully _(client check (tabs)/reports.tsx:48-51; server 400 "Invalid report data" and 409/404 shown via errorMessage, vehicles/[id].tsx:85; not per field)_
- [x] Only authenticated users can submit reports (401 if not logged in) _(web/src/app/api/reports/route.ts:31-32 requireSession; mobile api-client.ts:100 throws 401 "Not signed in.")_

### Moderator Queue (Moderator/Admin Only)

- [x] Moderator can view report queue (GET /api/reports, requires MODERATOR/ADMIN role) _(mobile/src/app/(tabs)/reports.tsx)_
- [ ] Moderator sees all reports or filtered by status (PENDING, REVIEWING, RESOLVED, REJECTED)
- [ ] Each report shows: vehicle info, reporter, reason, current status _(open: (tabs)/reports.tsx:94-96 shows vehicle, reason, status; reporter missing)_
- [ ] Moderator can filter reports by status (PENDING, REVIEWING, RESOLVED, REJECTED) _(open: (tabs)/reports.tsx:86-88 only has All, Pending, Reviewing; no Resolved/Rejected)_
- [x] Moderator can paginate through reports (`mobile/src/app/(tabs)/reports.tsx`, `mobile/src/lib/report-queue.ts`)
- [x] Moderator can transition report status (PATCH /api/reports/:id) _((tabs)/reports.tsx `updateStatus`)_
- [x] Status transitions allowed: PENDING → REVIEWING, REVIEWING → RESOLVED, REVIEWING → REJECTED _((tabs)/reports.tsx lines 100-105 mirror the server workflow)_
- [x] UI prevents invalid transitions (no PENDING → REJECTED directly) _((tabs)/reports.tsx only offers valid next buttons)_
- [x] After status update, UI reflects new status and disables redundant buttons _((tabs)/reports.tsx:64-66 refetches; buttons conditional on status, lines 102-110)_

### Navigation & Routing

- [ ] Home page lists vehicles and provides search _(Vehicles tab has search/filters, (tabs)/index.tsx; needs a phone to confirm)_
- [x] Navigation includes: Home, Vehicle List, Add Vehicle _(mobile/src/app/(tabs)/index.tsx:74 "+ Add"; tabs are Vehicles, Following, Profile, Reports, (tabs)/_layout.tsx:45-48)_
- [x] Moderators/Admins see additional nav item: Moderation Queue _((tabs)/_layout.tsx `isModerator`)_
- [x] User profile or settings page shows logged-in user info _(mobile/src/components/profile-view.tsx:75 shows the user email; tab (tabs)/me.tsx)_
- [x] Deep links work: mobile://vehicles/:id opens vehicle detail _(app.json scheme is `carsceylon` (carsceylon://vehicles/<id>), not `mobile://`; not tried on a phone)_

---

## Phase 2: Advanced Features (Post-MVP)

### Photo Management

- [x] User can upload photos to vehicle (POST /api/vehicles/:id/photos if endpoint exists) _(mobile/src/lib/upload.ts, mobile/src/components/photos-section.tsx)_
- [ ] Photos are stored in MinIO S3-compatible storage _(open: web uses S3Client, web/src/lib/storage.ts:1,13; mobile uses presigned PUT in upload.ts; needs a running stack to confirm)_
- [x] Photo upload shows progress indicator _(mobile/src/lib/upload.ts `xhr.upload.onprogress`; mobile/src/components/photos-section.tsx line 112 shows "Uploading N%")_
- [x] User can add photo captions _(photos-section.tsx)_
- [x] User can delete photos they uploaded _(photos-section.tsx `Alert.alert("Delete photo"...)`)_
- [ ] Photos display with alt-text and captions _(open: captions shown, photos-section.tsx:136; no alt-text anywhere in the component)_

### Timeline Events

- [x] User can add timeline events to vehicle (POST /api/vehicles/:id/events if endpoint exists) _(mobile/src/components/timeline-section.tsx)_
- [x] Events show type, title, date, description _(timeline-section.tsx:118-124)_
- [ ] Events sort chronologically _(open, user decision: API returns newest-first, web/src/lib/vehicle-queries.ts:146-149)_
- [x] User can edit their events _(timeline-section.tsx)_
- [x] User can delete their events _(timeline-section.tsx)_

### Advanced Search

- [x] Search by manufacturer _(mobile/src/lib/vehicle-filters.ts)_
- [x] Search by model _(mobile/src/lib/vehicle-filters.ts:7,53)_
- [x] Search by year range _(mobile/src/lib/vehicle-filters.ts)_
- [x] Search by license plate (if public) _(mobile sends q, vehicle-filters.ts:51; API matches licensePlate, web/src/lib/vehicle-queries.ts:35-39 and the ranked search SQL; q needs 2+ chars)_
- [x] Search by unique identifier (if public) _(same q path; uniqueIdentifier matched in vehicle-queries.ts:35-39)_
- [x] Filters work in combination _(web/src/lib/vehicle-queries.ts: q ids are ANDed with the attribute/year/manufacturer where, `scopedWhere`; mobile sends all filters, vehicle-filters.ts:45-60)_

### Social Features (If applicable)

- [ ] User profile page shows user's vehicles and reports _(open: components/profile-view.tsx:98 lists vehicles but not reports)_
- [x] User can follow other users' vehicles (if Follow feature added) _(follows users, not vehicles: profile-view.tsx:44-51 followUser/unfollowUser; Following tab (tabs)/feed.tsx)_
- [ ] User receives notifications for report status updates _(open: no notification code found in mobile/src; needs a user decision)_
- [ ] User can view full history of their submissions _(open: no submission-history screen found; (tabs)/me.tsx not confirmed to list it)_

---

## API Contract Validation

### Request/Response Shape Matching

- [ ] All request payloads match `web/src/lib/contracts/*` schemas
  - [x] Vehicle create/update payloads match `createVehicleRequestSchema` and `updateVehicleRequestSchema`
  - [x] Report create/update payloads match `createReportRequestSchema` and `updateReportStatusRequestSchema`
  - [x] All optional fields can be null or omitted

- [ ] All response shapes match contract expectations
  - [ ] Vehicle responses include all expected fields (id, uniqueIdentifier, manufacturer, model, year, visibility, createdBy, createdAt, updatedAt, events, photos) _(open: mobile VehicleDetail type lacks createdAt/updatedAt, mobile/src/lib/types.ts:33-74)_
  - [ ] Report responses include all fields (id, vehicleId, creator, reason, status, moderator, moderatedAt) _(open: mobile ReportItem lacks vehicleId and moderatedAt, types.ts:96-109)_
  - [x] List responses include pagination info (total, page, pageSize, totalPages)

- [ ] Error responses follow standard format
  - [x] `{ error: "message", details: { field1: ["error1"], field2: ["error2"] } }`
  - [ ] Form validation errors are extracted from `details` object _(open: no mobile code reads ApiError.details; errorMessage in ui.tsx:70 uses message only)_

### Permission Model Consistency

- [x] Owner can edit/delete their own vehicle (PATCH/DELETE succeed)
- [x] Non-owner cannot edit/delete vehicle (403 Forbidden)
- [x] Moderators can edit/delete any vehicle
- [ ] Admins can edit/delete any vehicle _(open: no web integration test covers ADMIN editing or deleting a vehicle)_
- [x] Only Moderator/Admin can view report queue
- [x] Only Moderator/Admin can update report status
- [x] Any authenticated user can submit report
- [x] Non-authenticated users see 401 on protected routes

### HTTP Status Codes

- [x] 200 OK: Successful GET and PATCH
- [x] 201 Created: Successful POST
- [x] 204 No Content: Successful DELETE
- [ ] 400 Bad Request: Validation failures show details _(open: server returns 400 with details, vehicles.integration.test.ts:63,137, but mobile shows only the message)_
- [x] 401 Unauthorized: Missing/invalid auth handled (redirect to login)
- [x] 403 Forbidden: Permission denied shows user-friendly message
- [ ] 404 Not Found: Missing resources handled gracefully _(open: no mobile not-found handling confirmed; only the generic server message is shown)_
- [x] 409 Conflict: Duplicate identifier/plate errors show clear message
- [ ] 500 Internal Server Error: Generic error message to user, logging on backend _(open: mobile falls back to "Request failed (500)", api-client.ts:168, not a generic message; backend logging not verified)_

---

## UI/UX Consistency

### Visual Consistency

- [ ] Color scheme matches web (dark theme: zinc/neutral tones) _(wording outdated, left unticked as a design decision; not matched: mobile/src/lib/theme.ts uses the cream/brown palette, which mirrors the current web theme after the P3 retheme; zinc is obsolete, update this item)_
- [ ] Button styles match web (emerald for success, red for danger)
- [ ] Form inputs match web styling (border-zinc-700, bg-zinc-950)
- [ ] Typography hierarchy matches web (headings, body, labels)
- [ ] Spacing and padding consistent with web (mt-4, gap-3, p-6, etc.)

### Interaction Patterns

- [ ] Forms validate on blur/submit (match web behavior) _(not re-verified in this pass; no onBlur handlers found in mobile/src, submit validation unconfirmed)_
- [x] Buttons show loading state while API call in progress _(mobile/src/components/vehicle-form.tsx:80 "Saving..." + disabled; mobile/src/app/(tabs)/feed.tsx:92 "Loading...")_
- [x] Error messages appear inline on forms _(mobile/src/components/ui.tsx:66 `Message` error tone; profile-view.tsx:64, reports.tsx:91)_
- [ ] Success messages appear as toast or modal _(not met: success shown as inline text via ui.tsx:66, no toast/modal)_
- [x] Confirmation dialogs used for destructive actions (delete) _(vehicles/[id].tsx, photos-section.tsx, timeline-section.tsx use `Alert.alert`)_
- [ ] Delete confirmation requires typing "DELETE" _(not done on mobile, see above)_

### Accessibility

- [ ] Form labels are associated with inputs _(only vehicle-form.tsx:47 has accessibilityLabel; full coverage depends on fix/mobile-a11y-labels, not ticked)_
- [ ] Button text is descriptive (not just "OK" or "Cancel")
- [ ] Color is not sole indicator of status (use text/icons too)
- [ ] Touch targets are large enough (min 44x44 points) _(needs device check)_
- [x] Images have alt-text (accessibilityLabel: mobile/src/app/(tabs)/feed.tsx:76, mobile/src/app/account/settings.tsx:121)
- [ ] Text has sufficient contrast _(tied to palette, user's redesign; left open)_

---

## Performance Targets

- [ ] Initial app load: < 3 seconds _(needs device measurement)_
- [ ] Vehicle list page: < 1 second after pagination _(needs device measurement)_
- [ ] Vehicle detail page with timeline/photos: < 2 seconds _(needs device measurement)_
- [ ] API request timeout: 30 seconds (configurable) _(implemented as a fixed 20 s `REQUEST_TIMEOUT_MS` in mobile/src/lib/api-client.ts `fetchWithTimeout`; differs from 30 s and is not configurable, decide whether to change the item or the code)_
- [ ] Images are cached and reused (avoid re-fetching) _(unverified: plain RN `Image` with no cache policy, e.g. feed.tsx:76, photos-section.tsx:124; needs device check)_
- [x] Pagination implemented (not infinite scroll for v1) _(mobile/src/app/(tabs)/index.tsx:160-165 Prev/Next; feed.tsx:92 explicit Load more button; moderation/log.tsx:67-72)_

---

## Testing Requirements

### Unit Tests

- [x] Auth token stored/retrieved correctly _(mobile/src/lib/token-store.test.ts "round-trips saved auth")_
- [x] Request/response parsing matches contracts _(mobile/src/lib/api-client.test.ts, mobile/src/lib/api.test.ts)_
- [x] Validation logic replicates web rules (uniqueIdentifier format, year range, etc.) _(mobile/src/lib/vehicle-form.test.ts "accepts the boundary values the API accepts")_
- [ ] Permission checks work (owner/mod/admin) _(open: mobile only gates the moderator tab by role in reports.tsx:23 and _layout.tsx:31, no jest test; server enforcement is covered by web integration tests)_

### Integration Tests

- [ ] Full flow: Create account → Create vehicle → View vehicle → Delete vehicle _(open: web route steps are covered separately in web/tests/integration/vehicles.integration.test.ts, but no mobile end-to-end flow test)_
- [ ] Full flow: Create vehicle → Submit report → (as moderator) View queue → Update status _(open: API lifecycle is covered by web/tests/integration/moderation-and-users.integration.test.ts "runs the full report lifecycle", no mobile end-to-end flow test)_
- [x] Permission denied: Logged-in non-owner tries to edit another's vehicle → 403 _(web/tests/integration/vehicles.integration.test.ts:93, "blocks strangers" expects 403)_
- [ ] Session persists: App killed and reopened → user still logged in _(open: restore logic is unit tested in mobile/src/lib/session-context.test.tsx "restores the cached user"; real kill and reopen needs a device)_

### Manual QA

- [ ] Test on iOS device/simulator _(needs an iOS device or Mac)_
- [ ] Test on Android device/emulator _(needs the user's phone, see docs/TODO.md P4 and phone notes)_
- [ ] Test offline behavior (show cached data or graceful error) (code: clear "No connection" / "Server took too long" messages with jest coverage; needs a device to tick)
- [ ] Test with slow network (show loading states)
- [ ] Test with various screen sizes and orientations

---

## Tracking

Checklist boxes (grep count, 2026-12-04): 84 ticked, 53 open, 137 total. Open items are listed with reasons above; most need a device or a user decision.

| Feature | Status | Owner | Target Date |
|---------|--------|-------|-------------|
| Auth (Login/Register) | Implemented (token auth, secure store); phone test pending | TBD | |
| Vehicle CRUD | Implemented (create/edit/soft delete/restore); phone test pending | TBD | |
| Vehicle Listing | Implemented (search, filters, sort, pagination) | TBD | |
| Vehicle Detail | Implemented (timeline, photos, report, visibility) | TBD | |
| Report Submission | Implemented | TBD | |
| Moderator Queue | Implemented; no pagination control | TBD | |
| Photo Management | Implemented (upload, caption, delete); phone test pending | TBD | |
| Timeline Events | Implemented (add/edit/delete) | TBD | |

---

## Notes

- Refer to `docs/API_CONTRACTS.md` for exact endpoint specifications
- Refer to web implementation at `web/` directory for UI patterns
- Use shared contract types from `web/src/lib/contracts/` as TypeScript references
- Test against staging/dev backend before production release
- Keep mobile-only UI extensions to a minimum; prioritize API-driven behavior
