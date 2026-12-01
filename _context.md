### 12-01 UTC — FIXED: prefetched Logout link was signing everyone out
Changed: Middleware `?why=` traces showed `no_cookie` (secret present, 418-char cookie header, 0 `mmr_session`). Cause: navbar Logout was `<Link href="/api/auth/logout">` + GET handler → Next prefetch cleared the session on every signed-in render. Logout is now POST-only via `LogoutButton` (form, 303); GET redirects to `/` and clears nothing; guard test bans logout hrefs.
Status: jest 1094 + tsc + build green. Next: merge → sign in on prod → confirm `/portal` + `/join` pre-fill work.

### 12-01 UTC — Gala registration with Stripe (cart → checkout → paid), replaces Google Form
Changed: V041 (`gala_events`/`gala_orders`/`gala_attendees`, seed `gala-2027` $60/$70, cap 250, deadline 01-15), `/gala/[slug]` cart page + `/api/gala/[slug]/*`, webhook `paymentType='Gala'` branch → 'Gala Ticket' + 'Donation' payments rows, 3 bilingual emails. Club absorbs card fees; no Zelle/Venmo; no refunds.
Status: + bilingual errors, test-run mode (`gala-2027-test`, simulated pay, feedback), `/admin/gala` (status, orders, CSV, soft/hard close, reminders), one-person-once. tsc/lint/build + jest 1125 green. ⚠️ V041 NOT applied → NOT browser-checked. Next: apply V041 → volunteers test → one real-card test.

### 12-01 UTC — PROD: middleware rejects every signed-in session (diagnosing)
Changed: Reproduced in Cathy's Chrome — navbar (server `getSession`) shows "Cathy · Active" but `/portal`, `/portal/profile`, `/api/members/me`, `/api/payments/pending`, `/api/events/calendar` all 307 → `/login`. Ruled out: SWA `JWT_SECRET` unchanged since July (prefix check), no auth code changes, not build-time inlined. Lead: SWA settings written 11-28 05:13 UTC. Middleware now logs WHY it rejects (`?why=` on the /login redirect + App Insights trace, counts/lengths only).
Status: diagnostics PR open. Next: merge → reload /portal signed in → read `why` → fix.
