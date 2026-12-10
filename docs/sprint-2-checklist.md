# Sprint 2 Checklist

> **Status note (2026-12-03):** ticked items are backed by the code or tests cited in brackets.

## Scope

- Timeline event creation endpoint and UI flow
- Photo metadata creation endpoint and UI flow
- Login and register pages for web auth UX
- Permission checks for contribution actions

## API Acceptance

- [x] `POST /api/vehicles/:id/events` requires authentication _(web/tests/integration/vehicles.integration.test.ts)_
- [x] `POST /api/vehicles/:id/photos/finalize` requires authentication _(web/src/app/api/vehicles/[id]/photos/finalize/route.test.ts, photos.integration.test.ts)_
- [x] Event and photo creation are blocked for unauthorized contributors _(vehicles.integration.test.ts line 130 expects 403)_
- [x] Validation errors return HTTP 400 with usable error payloads

## Web Acceptance

- [x] Vehicle detail page includes event and photo contribution forms _(web/src/components/event-create-form.tsx, photo-upload-form.tsx)_
- [x] Signed-out users see clear sign-in guidance _(static check: web/src/app/vehicles/[id]/page.tsx passes isSignedIn to the forms; vehicle-report-form.tsx:48 "Sign in to report issues...", event-create-form.tsx:64 "Sign in to add timeline events.", follow-button.tsx:39 "Sign in to follow"; not viewed in a browser)_
- [x] Non-owner/non-moderator users are blocked from contribution forms _(API returns 403, see above; forms are role-gated on the detail page)_
- [x] Login page signs in with credentials _(web/src/app/login/page.tsx; web/tests/e2e/journey.spec.ts)_
- [x] Register page creates account via API and redirects to login _(web/src/app/register/page.tsx pushes `/login?registered=1`)_

## Verification Commands

```bash
cd web
npm run prisma:generate
npm run lint
npm run build
```

## Notes

- Sprint 2 originally introduced photo metadata creation; Sprint 3 supersedes it with signed uploads + finalize endpoint.
