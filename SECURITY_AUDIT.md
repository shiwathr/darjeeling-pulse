# Darjeeling Pulse — Security Audit

**Branch:** `release/production-hardening`  
**Base:** `origin/main` (`79a957c`)  
**Target release:** Controlled Public Beta  
**Deployment note:** Rules and code changes on this branch have **NOT** been deployed to production or merged to `main`.

## 1. Vulnerabilities Discovered & Fixes Implemented

| # | Severity | Area | Finding | Fix on `release/production-hardening` |
|---|---|---|---|---|
| 1 | **Critical** | `firestore.rules` (`/junctions`) | Any authenticated user could arbitrarily overwrite junction `status`, inflate `reporters`, or push `updatedAt` +5 minutes into the future without filing a report. | Locked ALL writes (`create`, `update`, `delete`) on `/junctions/{junctionId}` strictly to `isAdmin()`. Live junction status is derived purely from `/reports` in `applySmartEstimates()`. Removed non-admin `updateDoc` on `/junctions` from `firebase-sync.js`. |
| 2 | **High** | `firestore.rules` (`/reports` voting) | Any non-author signed-in user could increment `votes` repeatedly on the same report. | Added `/reports/{reportId}/confirmations/{uid}` (immutable, owner `get` only, `list` denied). `confirmReport()` now executes an atomic `writeBatch` verified by `!exists(...) && existsAfter(...)` in `firestore.rules`. Client also tracks confirmed IDs in `localStorage`. |
| 3 | **High** | `firestore.rules` (`/reports` resolve) | Any signed-in user could resolve (`resolved: true`) other users' jam or blocked reports, silencing legitimate alerts. | Restricted `resolved` updates strictly to the report author (`resource.data.authorUid == request.auth.uid`) or `isAdmin()`. Non-authors now see an **Update** button in the UI to submit a fresh report instead. |
| 4 | **High** | `firestore.rules` (`/reports` TTL) | `expiresAt` was optional on `/reports` creation, letting malicious clients create never-expiring reports. | Made `expiresAt` **required on `create`** with `isValidTtlExpiry(request.resource.data.expiresAt)` (`> request.time` and `<= request.time + 6d`). Optional only on `update` for legacy pre-TTL docs. |
| 5 | **Medium** | `firebase-sync.js` (error leaks) | `handleFirestoreError()` logged and threw serialized JSON containing `userId`, `email`, `emailVerified`, and `providerInfo` into the browser console and auth modal. | Replaced with safe user-facing messages keyed by error code; removed all email, UID, and provider metadata from logs and UI errors. |
| 6 | **Medium** | `firestore.rules` (`/trips`) | Trip creation did not verify that `fromId` and `toId` exist in `/junctions`. | Added `exists(/databases/$(database)/documents/junctions/...)` checks for both `fromId` and `toId`. |
| 7 | **Medium** | `server.js` (path traversal & headers) | `filePath.startsWith(ROOT)` allowed prefix-sibling bypass; missing non-HTML assets returned HTTP `200` with `index.html`; missing `X-Frame-Options`, `Referrer-Policy`, and `Permissions-Policy`. | Fixed root check to `filePath === rootResolved \|\| filePath.startsWith(rootResolved + path.sep)`. Blocked documentation/config files, `.github/`, and `/tests/`. Added `404` for missing non-HTML assets, `405` for non-GET/HEAD, and security headers. |
| 8 | **Medium** | `app.js` (duplicate writes) | Double-tapping submit on report or trip modals could publish duplicate Firestore documents. | Added `isSubmittingReport` / `isSubmittingTrip` locks with disabled button states (`Publishing…` / `Sharing…`). |

## 2. Admin Role-Based Access Control

- `isAdmin()` restricts administrative actions strictly to the bootstrapped verified owner account:
  - `request.auth != null && request.auth.token.email_verified == true && request.auth.token.email == 'shiwathr@gmail.com'`
- When a backend Admin SDK is added in Phase 2, additional moderators can be onboarded via verified custom claims.
- `/admin/{document=**}` and `/config/{document=**}` are explicitly admin-only.
- Default catch-all denies all other paths (`allow read, write: if false;`).

## 3. Recommended Phase 2 (Beyond Spark / Starter Tier)

- **Firebase App Check (reCAPTCHA v3 / Enterprise):** Protects Firestore and Auth endpoints from automated bot abuse and scripted report spam.
- **Server-side rate limiting & abuse controls:** Move report submission behind a lightweight Cloud Function / Cloud Run API endpoint with per-UID sliding window limits (e.g. max 5 reports / 10 min) and server timestamps.
- **Public/Private document split:** Store `authorUid` only in a private `/report_owners/{reportId}` collection readable only by the owner/admin, so public reads never expose UIDs.
- **Content Security Policy (CSP):** Add a strict `Content-Security-Policy` header in `server.js` once all CDN script/font/tile origins are finalized.

## 4. Remaining Risks for Public Beta

- Because Firestore has no native per-user write rate limiting in rules alone, a signed-in Google account could still submit multiple valid reports until App Check or a backend proxy is enabled.
- `authorUid` remains stored on `/reports` and `/trips` documents for ownership verification until a Cloud Functions proxy splits private metadata out.
