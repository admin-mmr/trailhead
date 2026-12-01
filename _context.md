### 12-01 UTC — FIXED: prefetched Logout link was signing everyone out
Changed: Middleware `?why=` traces showed `no_cookie` (secret present, 418-char cookie header, 0 `mmr_session`). Cause: navbar Logout was `<Link href="/api/auth/logout">` + GET handler → Next prefetch cleared the session on every signed-in render. Logout is now POST-only via `LogoutButton` (form, 303); GET redirects to `/` and clears nothing; guard test bans logout hrefs.
Status: jest 1094 + tsc + build green. Next: merge → sign in on prod → confirm `/portal` + `/join` pre-fill work.

### 12-01 UTC — PROD: middleware rejects every signed-in session (diagnosing)
Changed: Reproduced in Cathy's Chrome — navbar (server `getSession`) shows "Cathy · Active" but `/portal`, `/portal/profile`, `/api/members/me`, `/api/payments/pending`, `/api/events/calendar` all 307 → `/login`. Ruled out: SWA `JWT_SECRET` unchanged since July (prefix check), no auth code changes, not build-time inlined. Lead: SWA settings written 11-28 05:13 UTC. Middleware now logs WHY it rejects (`?why=` on the /login redirect + App Insights trace, counts/lengths only).
Status: diagnostics PR open. Next: merge → reload /portal signed in → read `why` → fix.

### 11-30 UTC — Local dev sign-in fixed (`start-dev.sh`)
Changed: Local had no `AUTH_SECRET`/`JWT_SECRET` → every `/api/auth/*` 500'd (MissingSecret) and sign-in never stuck. `start-dev.sh` now loads them from Keychain (`MMR_LOCAL_AUTH_SECRET`, `MMR_LOCAL_JWT_SECRET`), generating random local-only values on first run.
Status: verified `/api/auth/session` 200 locally. Only email+password works locally — Google/Microsoft buttons show but silently bounce (no client IDs in Keychain). Next: optional local Google OAuth.
