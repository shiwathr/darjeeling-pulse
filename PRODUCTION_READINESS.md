# Darjeeling Pulse — Production Readiness Checklist

**Branch:** `release/production-hardening`  
**Production URL:** https://djpulse.cloud.run  
**Default Cloud Run URL:** https://darjeeling-pulse-931005182467.asia-southeast1.run.app  
**Firebase Project:** `triple-element-86t0w` · **Firestore DB:** `darjeeling-pulse-db` (`asia-southeast1`)

## 1. Current Production Status (Pre-Merge)

- Live service (`main`, Cloud Run) is untouched and serving 100% traffic.
- Firestore TTL policies verified **`ACTIVE`** on both `reports.expiresAt` and `trips.expiresAt`.
- Google Sign-In authorized domains include `localhost`, `darjeeling-pulse-931005182467.asia-southeast1.run.app`, `darjeeling-pulse-g6guxoabya-as.a.run.app`, and `djpulse.cloud.run`.

## 2. Deployment Order (IMPORTANT — When Ready to Release)

To avoid breaking active users during rollout:

1. **Merge** `release/production-hardening` → `main` after review.
2. **Deploy the web app first** to Cloud Run (`darjeeling-pulse`, `asia-southeast1`) so clients begin sending atomic `confirmations/{uid}` batches and stop attempting non-admin `/junctions` writes.
3. **Seed official junctions** (if any are missing in `/junctions`) using the verified owner account (`shiwathr@gmail.com`).
4. **Deploy updated `firestore.rules`** after clients have refreshed (`sw.js` cache `v17` forces fresh assets).
5. **Smoke-test** on mobile (Android Chrome + iOS Safari) and desktop:
   - Welcome 3D screen & `No recent reports` / `Last updated` states.
   - Google Sign-In & Sign-Out (no email shown in toast or console).
   - Report submission (GPS rounding ~110 m, duplicate tap blocked).
   - Confirm vote from a second Google account (succeeds once, blocked on repeat).
   - Non-author cannot resolve/delete another user's report.

## 3. Manual Firebase Console Configuration Recommended Before Broad Launch

- [ ] **Enable Firebase App Check** (reCAPTCHA v3 / Enterprise) for the Web App (`1:931005182467:web:92cc0c09c0c3b0fa231436`) and monitor metrics before enforcing.
- [ ] **Verify Auth Authorized Domains** in Firebase Console → Authentication → Settings → Authorized domains (`djpulse.cloud.run` + Cloud Run URLs).
- [ ] **Set up Budget Alerts** in Google Cloud Billing if upgrading off Starter Tier.
- [ ] **Optional:** Provision custom claim `admin: true` for additional moderators if needed.

## 4. Rollback Procedure

- **Cloud Run web app rollback:** Route 100% traffic back to the previous revision (e.g. `darjeeling-pulse-00019-tr8`) in Cloud Run Revisions or via:
  ```bash
  gcloud run services update-traffic darjeeling-pulse \
    --region=asia-southeast1 --project=triple-element-86t0w \
    --to-revisions=<PREVIOUS_REVISION>=100
  ```
- **Firestore rules rollback:** Re-release the previous ruleset version in Firebase Console → Firestore → Rules → History.
- **Git rollback:** `git revert <merge-commit>` on a hotfix branch and redeploy.
