# Cars of Ceylon mobile app

Expo (React Native) app for Cars of Ceylon. It talks to the web API in `../web` and has the same features as the web
app, including the moderator tools. Screens use Expo Router.

## Requirements

- Node 26 (`engines.node` is `>=26`; the repo `.nvmrc` pins it).
- Expo Go on your phone for day-to-day development (`npm start` runs `expo start --go`).
- The web app and its database running on your PC (the API listens on port 3000).

To run the app on a phone, see [docs/MOBILE_DEV.md](../docs/MOBILE_DEV.md).

## Setup

```
cd mobile
npm ci
```

Optionally copy `.env.example` to `.env.local` and set `EXPO_PUBLIC_API_BASE_URL` (see below). Leave it empty in
development.

## Scripts

| Script | Command | Purpose |
|---|---|---|
| `npm start` | `expo start --go` | Start the dev server for Expo Go |
| `npm run start:dev-client` | `expo start --dev-client` | Start the dev server for a development build |
| `npm run android` | `expo start --go --android` | Start for Expo Go and open on Android |
| `npm run ios` | `expo start --ios` | Start and open on iOS |
| `npm run web` | `expo start --web` | Start the web target |
| `npm run lint` | `eslint .` | Lint |
| `npm run typecheck` | `tsc --noEmit` | Type-check |
| `npm test` | `jest` | Run the tests |

## API address

Resolved in `src/lib/config.ts`, in this order:

1. `EXPO_PUBLIC_API_BASE_URL` always wins (set it in `mobile/.env.local`, or per profile in `eas.json`). Trailing
   slashes are removed.
2. In development with Expo Go, the host the bundle was loaded from (your PC's LAN address) is reused on port 3000:
   `http://<PC LAN IP>:3000`.
3. Otherwise `http://localhost:3000` (emulators on the same machine).

Release builds refuse a non-https API address and throw at start-up. Development builds, and EAS profiles that set
`EXPO_PUBLIC_ALLOW_CLEARTEXT=1` (the `development` profile), may use plain HTTP.

## Tests

Tests use Jest with the `jest-expo` preset and `@testing-library/react-native`. The `@/` alias maps to `src/`.

- Never put test files under `src/app`: Expo Router would bundle them as routes. Put them in `src/__tests__` or next
  to the module they test (for example `src/lib/config.test.ts`).
- Do not add `expo-modules-core` as a direct dependency; Jest finds it through `moduleDirectories`.
- Install Expo packages with `npx expo install`.

## Project layout

- `src/app`: Expo Router routes (sign-in, forgot password, tabs, vehicles, account, moderation, user profiles).
- `src/components`: shared UI components.
- `src/lib`: API client, config, session and token storage, hooks, formatting, theme and other helpers.
- `src/__tests__`: tests that do not belong next to a module.
- `app.json` and `app.config.js`: Expo config. `app.config.js` enables Android cleartext traffic only when
  `EXPO_PUBLIC_ALLOW_CLEARTEXT=1`.

## EAS build profiles (`eas.json`)

| Profile | Notes |
|---|---|
| `development` | Development client, internal distribution, Android APK, `EXPO_PUBLIC_ALLOW_CLEARTEXT=1` |
| `preview` | Internal distribution, Android APK, `EXPO_PUBLIC_API_BASE_URL` is a staging placeholder to replace |
| `production` | `autoIncrement` on, `EXPO_PUBLIC_API_BASE_URL` is a placeholder to replace with your https domain |

The `REPLACE-WITH-YOUR-DOMAIN` placeholders in `eas.json` must be set before a preview or production build.
