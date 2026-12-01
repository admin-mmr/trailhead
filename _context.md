### 12-01 UTC — Gala registration with Stripe (cart → checkout → paid), replaces Google Form
Changed: V041 (`gala_events`/`gala_orders`/`gala_attendees`, seed `gala-2027` $60/$70, cap 250, deadline 01-15), `/gala/[slug]` cart page + `/api/gala/[slug]/*`, webhook `paymentType='Gala'` branch → 'Gala Ticket' + 'Donation' payments rows, 3 bilingual emails. Club absorbs card fees; no Zelle/Venmo; no refunds.
Status: + bilingual errors, test-run mode (`gala-2027-test`, simulated pay, feedback), `/admin/gala` (status, orders, CSV, soft/hard close, reminders), one-person-once. tsc/lint/build + jest 1125 green. ⚠️ V041 NOT applied → NOT browser-checked. Next: apply V041 → volunteers test → one real-card test.

### 11-30 UTC — Local dev sign-in fixed (`start-dev.sh`)
Changed: Local had no `AUTH_SECRET`/`JWT_SECRET` → every `/api/auth/*` 500'd (MissingSecret) and sign-in never stuck. `start-dev.sh` now loads them from Keychain (`MMR_LOCAL_AUTH_SECRET`, `MMR_LOCAL_JWT_SECRET`), generating random local-only values on first run.
Status: verified `/api/auth/session` 200 locally. Only email+password works locally — Google/Microsoft buttons show but silently bounce (no client IDs in Keychain). Next: optional local Google OAuth.

### 11-30 UTC — Renewing members skip the Info step on `/join`
Changed: Signed-in member whose record passes the form's validation goes Plan → Pay (Back → Plan; "Edit details" in the Renewing-as banner reopens the pre-filled form). Incomplete records (45 actives have blank Gender) land on the form with only the gaps flagged. Shared `validateInfo()` in `join/_components/shared.tsx`. Enroll call skipped for skippers (it was a no-op for unchanged renewals). Signed-out visitors (renewal emails link to plain `/join`) get a "Renewing? Sign in" banner → `/login?from=/join`.
Status: 6 new jest tests, jest 1082 + tsc + build green; logged-out flow browser-checked. Logged-in NOT browser-checked — local dev has no `AUTH_SECRET` (MissingSecret 500). Next: verify on prod after deploy.
