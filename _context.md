### 12-01 21:30 UTC — Gala: full confirmation to everyone in the group + V041 applied
Changed: V041 applied + verified; `gala-2027` hidden (draft) pending test run; schema snapshot + integration DDL regenerated. New `MIGRATION_V042` (`gala_attendees.email`), optional guest email on the form, `galaRecipients()` mails registrant + every guest (typed email, else member on-file) the full confirmation in parallel; guest notice template replaced by `gala_guest_confirmation`.
Then tester feedback: seats hidden unless ≤20, time/venue/highlights on page + email (folded into V042), live member-ID check endpoint.
Status: V042 ✅ applied to prod 12-02 (verified, archived) + browser-checked on dev (EN/中文, mobile). jest 1170 green. PR #63 open; feedback changes not committed. Next: merge → apply V042 immediately → test run on `/gala/gala-2027-test`.

### 12-01 UTC — Renewal confirmation email + webapp email transport fixed
Changed: First live Stripe renewal (A0201, 2027-03-31→2028-03-31) sent no email: SWA lacked `GAS_WEBHOOK_URL`, error swallowed. `sendEmail` now falls back to `config.SheetsWebhookUrl`; fulfillment failures → App Insights; NEW `templates/renewal.ts` (warm bilingual, before → now, plan, receipt) + `registry-renewal.ts` previews.
Status: jest 1148 + tsc + build green. Next: merge → resend A0201's confirmation by hand; consider setting `GAS_WEBHOOK_URL` in SWA too.

### 12-01 UTC — FIXED: prefetched Logout link was signing everyone out
Changed: Middleware `?why=` traces showed `no_cookie` (secret present, 418-char cookie header, 0 `mmr_session`). Cause: navbar Logout was `<Link href="/api/auth/logout">` + GET handler → Next prefetch cleared the session on every signed-in render. Logout is now POST-only via `LogoutButton` (form, 303); GET redirects to `/` and clears nothing; guard test bans logout hrefs.
Status: merged (#60), verified on prod 12-01 — sign-in sticks, `/join` skips to Pay. Also `/join` now card-only (`PAY_METHODS` in `join/_components/shared.tsx`; add zelle/venmo back to re-enable); `/donate` + FAQ still offer Zelle/Venmo.
