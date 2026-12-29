# Darjeeling Pulse — Privacy Review

**Branch:** `release/production-hardening`  
**Tagline:** *Built to keep the hills moving on time.*

## 1. Data Collected & Purpose

| Data | Collection / Storage | Purpose | Retention |
|---|---|---|---|
| Google Display Name (first name only) | `/reports`, `/trips` | Community attribution (no email stored) | 5 days (Firestore TTL) |
| Firebase Auth UID | `/reports`, `/trips`, `/confirmations/{uid}` | Ownership & anti-duplicate voting | 5 days (with parent report/trip) |
| Approximate GPS coordinates (rounded to ~110 m) | `/reports` (optional) | Map halo near reported jam | 5 days (Firestore TTL) |
| Traffic status, hazard tag, short note | `/reports` | Live road awareness | 5 days (Firestore TTL) |
| Origin/destination junction, start & tentative end time | `/trips` | Traveler schedule coordination | 5 days (Firestore TTL) |
| Confirmed report IDs | Browser `localStorage` (`pulse_confirmed_reports_v1`) | Prevent accidental double-taps | Local only (max 100 IDs) |

## 2. Privacy Improvements Implemented

- **No email exposure:** `safeDisplayName()` strips email addresses and stores only the user's first name (max 30 chars) or `"Contributor"` / `"Traveler"`. Removed email from Google Sign-In welcome toast and error logs.
- **No error metadata leaks:** `handleFirestoreError()` no longer logs or surfaces UIDs, emails, or `providerInfo`.
- **Approximate GPS only:** `roundApproxCoord()` rounds optional `lat`/`lng` on public reports to **3 decimal places (~110 m)** before sending to Firestore, protecting exact homes, driveways, and stopping points.
- **Hidden voter lists:** `/reports/{reportId}/confirmations/{uid}` sets `allow list: if false;` and `allow get: if isAuthenticated() && request.auth.uid == uid;`, preventing enumeration of who confirmed a report.
- **No `authorUid` in local cache:** `stripPrivateFields()` removes `authorUid` and `email` before writing cached reports/trips to browser `localStorage`.
- **In-app disclosure:** Added a concise privacy note inside the **Report Road Status** modal informing contributors about ~110 m GPS rounding, no email shown, and 5-day auto-deletion.

## 3. Data Retention & Verified Firestore TTL Status

Verified directly via `gcloud firestore fields ttls list --database=darjeeling-pulse-db --project=triple-element-86t0w`:

- `reports.expiresAt`: **`ACTIVE`**
- `trips.expiresAt`: **`ACTIVE`**

Client queries also filter expired records via `isNotExpired()` / `isFreshWithin5Days()` so expired documents never appear even during the brief window before Firestore's background TTL sweeper removes them.

## 4. Known Limitations & Next Steps

- `authorUid` is currently present on public `/reports` and `/trips` documents because Firestore Security Rules do not support field-level read filtering. A Phase 2 backend endpoint can split `authorUid` into a private collection.
- Travelers should avoid typing personal phone numbers, vehicle plate numbers, or exact street addresses into free-text notes on public **Log Trip** / **Report Road Status** forms.
