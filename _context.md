### 12-01 00:47 UTC — NYRR: M2026 marathon reloaded + 9 errored events cleaned up
Changed: M2026 had 0 runners (processed 05-27, before race day, then marked Completed so the loader never went back) → reloaded via `--mode single`: 61,010 runners, 166 MMR-team, 21 auto-matched (first run lost its MySQL connection after a ~3h stall at age 56; rerun completed with no duplicates). Deleted 8 empty pre-race placeholder `nyrr_events` rows (4 duplicated races already loaded under real codes, 4 Summer Speed Series NYRR never posted results for); 26GM3 fixed from Error → Completed (218 runners were already loaded). Revert: `db/archive/REVERT_nyrr_error_cleanup_20261130.sql`.
Status: all 344 events Completed. Upcoming-race discovery is still broken: the scheduler only runs results-based `discover_current_events`; Haku `discover_upcoming_events` is never scheduled (another session is working on this).
Next: admins should review the 145 unmatched MMR-team M2026 runners in the match queue.

### 10-26 UTC — mmr-admin: admin role required on every non-public route
Changed: Any member with a portal `password_hash` could sign in at admin.mmrunners.org (`/auth/password` → role `'none'`) and, since most routes were `@login_required`-only, read every member's PII via `/api/district/*` + CSV exports and the Data Browser (`/api/tables/members`, incl. `password_hash`), or repoint the DB (`/api/connection/set`). Added `@require_role('admin')` to all 53 such routes (only `/api/me` stays login-only); `/` now shows a "No admin access" page (403) for role `'none'`. `test_auth_matrix.py` now enforces admin-by-default via `LOGIN_ONLY_ROUTES`.
Status: `pytest mmr-admin/tests` green (1609 passed). Not deployed.
Next: consider `super_admin` for `/api/connection/set`; escape `error` in `render_login()` (reflected into `/login?error=` HTML).

### 10-06 15:30 UTC — my.mmrunners.org outage: SWA custom domain binding had vanished
Changed: Site failed with a TLS cert-name mismatch (DNS CNAME intact, but `mmr-webapp` had `customDomains: []`, no delete in the 90-day activity log). Re-bound via `az staticwebapp hostname set` → Ready 15:15 UTC, cert CN=my.mmrunners.org. SWA app settings `NEXTAUTH_URL` + `NEXT_PUBLIC_APP_URL` → `https://my.mmrunners.org`; deploy workflow's build-time `NEXTAUTH_URL` changed to match (it is inlined at build, so the app setting alone did nothing). OAuth redirect URIs for Google + Entra added by user.
Status: domain + HTTPS verified 200; auth URLs switch on the next deploy of this commit.
Next: after deploy, confirm `/api/auth/providers` shows my.mmrunners.org callbacks + test a Google login. Rotate the MySQL password (exposed in plain text in SWA `DATABASE_URL`). Weekly renewal-reminders run failed 09-29 (likely missing `JOB_SECRET`).
