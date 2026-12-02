### 12-01 21:30 UTC — Gala: full confirmation to everyone in the group + V041 applied
Changed: V041 applied + verified; `gala-2027` hidden (draft) pending test run; schema snapshot + integration DDL regenerated. New `MIGRATION_V042` (`gala_attendees.email`), optional guest email on the form, `galaRecipients()` mails registrant + every guest (typed email, else member on-file) the full confirmation in parallel; guest notice template replaced by `gala_guest_confirmation`.
Status: jest 1143 + tsc + lint + build green; not committed. Next: merge → apply V042 immediately → test run on `/gala/gala-2027-test`.

### 12-01 UTC — FIXED: prefetched Logout link was signing everyone out
Changed: Middleware `?why=` traces showed `no_cookie` (secret present, 418-char cookie header, 0 `mmr_session`). Cause: navbar Logout was `<Link href="/api/auth/logout">` + GET handler → Next prefetch cleared the session on every signed-in render. Logout is now POST-only via `LogoutButton` (form, 303); GET redirects to `/` and clears nothing; guard test bans logout hrefs.
Status: jest 1094 + tsc + build green. Next: merge → sign in on prod → confirm `/portal` + `/join` pre-fill work.

### 12-01 UTC — Gala registration with Stripe (cart → checkout → paid), replaces Google Form
Changed: V041 (`gala_events`/`gala_orders`/`gala_attendees`, seed `gala-2027` $60/$70, cap 250, deadline 01-15), `/gala/[slug]` cart page + `/api/gala/[slug]/*`, webhook `paymentType='Gala'` branch → 'Gala Ticket' + 'Donation' payments rows, 3 bilingual emails. Club absorbs card fees; no Zelle/Venmo; no refunds.
Status: + bilingual errors, test-run mode (`gala-2027-test`, simulated pay, feedback), `/admin/gala` (status, orders, CSV, soft/hard close, reminders), one-person-once. tsc/lint/build + jest 1125 green. ⚠️ V041 NOT applied → NOT browser-checked. Next: apply V041 → volunteers test → one real-card test.

