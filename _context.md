### 11-30 UTC — Local dev sign-in fixed (`start-dev.sh`)
Changed: Local had no `AUTH_SECRET`/`JWT_SECRET` → every `/api/auth/*` 500'd (MissingSecret) and sign-in never stuck. `start-dev.sh` now loads them from Keychain (`MMR_LOCAL_AUTH_SECRET`, `MMR_LOCAL_JWT_SECRET`), generating random local-only values on first run.
Status: verified `/api/auth/session` 200 locally. Only email+password works locally — Google/Microsoft buttons show but silently bounce (no client IDs in Keychain). Next: optional local Google OAuth.

### 11-30 UTC — Renewing members skip the Info step on `/join`
Changed: Signed-in member whose record passes the form's validation goes Plan → Pay (Back → Plan; "Edit details" in the Renewing-as banner reopens the pre-filled form). Incomplete records (45 actives have blank Gender) land on the form with only the gaps flagged. Shared `validateInfo()` in `join/_components/shared.tsx`. Enroll call skipped for skippers (it was a no-op for unchanged renewals). Signed-out visitors (renewal emails link to plain `/join`) get a "Renewing? Sign in" banner → `/login?from=/join`.
Status: 6 new jest tests, jest 1082 + tsc + build green; logged-out flow browser-checked. Logged-in NOT browser-checked — local dev has no `AUTH_SECRET` (MissingSecret 500). Next: verify on prod after deploy.

### 12-01 00:47 UTC — NYRR: M2026 marathon reloaded + 9 errored events cleaned up
Changed: M2026 had 0 runners (processed 05-27, before race day, then marked Completed so the loader never went back) → reloaded via `--mode single`: 61,010 runners, 166 MMR-team, 21 auto-matched (first run lost its MySQL connection after a ~3h stall at age 56; rerun completed with no duplicates). Deleted 8 empty pre-race placeholder `nyrr_events` rows (4 duplicated races already loaded under real codes, 4 Summer Speed Series NYRR never posted results for); 26GM3 fixed from Error → Completed (218 runners were already loaded). Revert: `db/archive/REVERT_nyrr_error_cleanup_20261130.sql`.
Status: all 344 events Completed. Upcoming-race discovery was fixed separately in #49 (19ffa4b); as of the 11-30 check the DB still had 0 upcoming events, so confirm after its next scheduled run.
Next: admins should review the 145 unmatched MMR-team M2026 runners in the match queue.
