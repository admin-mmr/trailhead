### 12-01 UTC — Renewal confirmation email + webapp email transport fixed
Changed: First live Stripe renewal (A0201, 2027-03-31→2028-03-31) sent no email: SWA lacked `GAS_WEBHOOK_URL`, error swallowed. `sendEmail` now falls back to `config.SheetsWebhookUrl`; fulfillment failures → App Insights; NEW `templates/renewal.ts` (warm bilingual, before → now, plan, receipt) + `registry-renewal.ts` previews.
Status: jest 1148 + tsc + build green. Next: merge → resend A0201's confirmation by hand; consider setting `GAS_WEBHOOK_URL` in SWA too.

### 12-01 UTC — FIXED: prefetched Logout link was signing everyone out
Changed: Middleware `?why=` traces showed `no_cookie` (secret present, 418-char cookie header, 0 `mmr_session`). Cause: navbar Logout was `<Link href="/api/auth/logout">` + GET handler → Next prefetch cleared the session on every signed-in render. Logout is now POST-only via `LogoutButton` (form, 303); GET redirects to `/` and clears nothing; guard test bans logout hrefs.
Status: merged (#60), verified on prod 12-01 — sign-in sticks, `/join` skips to Pay. Also `/join` now card-only (`PAY_METHODS` in `join/_components/shared.tsx`; add zelle/venmo back to re-enable); `/donate` + FAQ still offer Zelle/Venmo.

### 12-01 UTC — Gala registration with Stripe (cart → checkout → paid), replaces Google Form
Changed: V041 (`gala_events`/`gala_orders`/`gala_attendees`, seed `gala-2027` $60/$70, cap 250, deadline 01-15), `/gala/[slug]` cart page + `/api/gala/[slug]/*`, webhook `paymentType='Gala'` branch → 'Gala Ticket' + 'Donation' payments rows, 3 bilingual emails. Club absorbs card fees; no Zelle/Venmo; no refunds.
Status: + bilingual errors, test-run mode (`gala-2027-test`, simulated pay, feedback), `/admin/gala` (status, orders, CSV, soft/hard close, reminders), one-person-once. tsc/lint/build + jest 1125 green. ⚠️ V041 NOT applied → NOT browser-checked. Next: apply V041 → volunteers test → one real-card test.
