### 12-01 UTC — PROD: middleware rejects every signed-in session (diagnosing)
Changed: Reproduced in Cathy's Chrome — navbar (server `getSession`) shows "Cathy · Active" but `/portal`, `/portal/profile`, `/api/members/me`, `/api/payments/pending`, `/api/events/calendar` all 307 → `/login`. Ruled out: SWA `JWT_SECRET` unchanged since July (prefix check), no auth code changes, not build-time inlined. Lead: SWA settings written 11-28 05:13 UTC. Middleware now logs WHY it rejects (`?why=` on the /login redirect + App Insights trace, counts/lengths only).
Status: diagnostics PR open. Next: merge → reload /portal signed in → read `why` → fix.

### 11-30 UTC — Local dev sign-in fixed (`start-dev.sh`)
Changed: Local had no `AUTH_SECRET`/`JWT_SECRET` → every `/api/auth/*` 500'd (MissingSecret) and sign-in never stuck. `start-dev.sh` now loads them from Keychain (`MMR_LOCAL_AUTH_SECRET`, `MMR_LOCAL_JWT_SECRET`), generating random local-only values on first run.
Status: verified `/api/auth/session` 200 locally. Only email+password works locally — Google/Microsoft buttons show but silently bounce (no client IDs in Keychain). Next: optional local Google OAuth.

### 11-30 UTC — Renewing members skip the Info step on `/join`
Changed: Signed-in member whose record passes the form's validation goes Plan → Pay (Back → Plan; "Edit details" in the Renewing-as banner reopens the pre-filled form). Incomplete records (45 actives have blank Gender) land on the form with only the gaps flagged. Shared `validateInfo()` in `join/_components/shared.tsx`. Enroll call skipped for skippers (it was a no-op for unchanged renewals). Signed-out visitors (renewal emails link to plain `/join`) get a "Renewing? Sign in" banner → `/login?from=/join`.
Status: 6 new jest tests, jest 1082 + tsc + build green; logged-out flow browser-checked. Logged-in NOT browser-checked — local dev has no `AUTH_SECRET` (MissingSecret 500). Next: verify on prod after deploy.
