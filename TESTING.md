# Darjeeling Pulse — Testing Guide & Results

## 1. Automated Checks (Zero Extra Dependencies)

Run all syntax checks and unit/integration tests using Node.js 20+:

```bash
npm run check
npm test
```

### What `tests/logic.test.js` covers:
- **Traffic status accuracy:** `unknown` (`No report`) exists in `STATUS_META` and `applySmartEstimates()` never fabricates `Clear` when no recent report or weather/rush estimate exists.
- **Privacy protections:** GPS rounding (~110 m, 3 decimal places), first-name-only display names, no email/UID/`providerInfo` leaks in error handlers or sign-in toast, and `stripPrivateFields()` on `localStorage` cache.
- **Duplicate submission & voting:** In-flight locks (`isSubmittingReport`, `isSubmittingTrip`), `CONFIRMED_STORAGE_KEY`, and atomic `writeBatch` writing `/reports/{docId}/confirmations/{uid}`.
- **5-day expiry / TTL:** Required `expiresAt` validation in `firestore.rules`, `Timestamp.fromMillis(now + TTL_DAYS_MS)` in `firebase-sync.js`, and client-side `isFreshWithin5Days()`.
- **Firestore rules structure:** `isAdmin()`, `/confirmations/{uid}` with `allow list: if false`, `existsAfter()` / `!exists()`, admin-only `/admin` and `/config`, and default deny.
- **PWA manifest validity:** Standalone mode, dark `#0d171b` theme/background, and icons array.
- **HTTP server hardening (`server.js`):** Security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`), blocked sensitive files (`firestore.rules`, `server.js`, `package.json`, `SECURITY_AUDIT.md`, `.firebaserc`), path traversal rejection, `404` on missing non-HTML assets, and `405` on disallowed HTTP methods.
- **Secret scan:** Checks source files for private key headers or hardcoded tokens.

## 2. Continuous Integration (GitHub Actions)

Workflow file: [`.github/workflows/ci.yml`](.github/workflows/ci.yml)

Runs on every pull request to `main` and every push to `release/**` or `main`:
1. `npm run check` (syntax validation across all JS modules).
2. `jq empty` validation on `manifest.json`, `package.json`, `firebase-blueprint.json`, `data/nodes.geojson`, and `data/routes.geojson`.
3. `npm test` (full Node.js test suite).

## 3. Running Firestore Rules Tests with Firebase Emulator (Optional Local)

When Java 11+ and `firebase-tools` are installed locally:

```bash
npx firebase-tools@latest emulators:start --only firestore
```

Key manual/emulator scenarios to verify:
1. Unauthenticated read on `/junctions`, `/reports`, `/trips` succeeds; unauthenticated write fails.
2. Non-admin write to `/junctions/{id}` fails (`permission-denied`).
3. Creating `/reports/{id}` without `expiresAt` fails; creating with valid 5-day `expiresAt` and existing `nodeId` succeeds.
4. Author confirming own report fails; another user confirming once with atomic batch succeeds; confirming a second time fails.
5. Non-author attempting to set `resolved: true` on someone else's report fails; author or admin succeeds.
6. Listing `/reports/{id}/confirmations` fails for all users.
7. Creating `/trips/{id}` with nonexistent `fromId`/`toId` fails.
