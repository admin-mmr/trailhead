### 12-02 UTC — Family members can only renew on the Family plan
Changed: A0001 (family B078, 2 people) paid $30 Individual and the trigger renewed BOTH members (+$20 upgrade later → correct $50 total, no fix needed). Rule in `lib/membership/family-plan.ts`: 2+ members sharing a FamilyID → 'family' only. `/join` shows only Family + bilingual note (`familyMemberCount` on `/api/members/me`, best-effort); `/api/payments/submit` 409s `family_plan_required` before any submission. Keyed on shared FamilyID, not `Type` (data inconsistent).
Status: jest 1172 + tsc + build green; 89 active members affected. Next: merge; PR #62 still pending + A0201 manual resend.

### 12-01 21:30 UTC — Gala: full confirmation to everyone in the group + V041 applied
Changed: V041 applied + verified; `gala-2027` hidden (draft) pending test run; schema snapshot + integration DDL regenerated. New `MIGRATION_V042` (`gala_attendees.email`), optional guest email on the form, `galaRecipients()` mails registrant + every guest (typed email, else member on-file) the full confirmation in parallel; guest notice template replaced by `gala_guest_confirmation`.
Then tester feedback: seats hidden unless ≤20, time/venue/highlights on page + email (folded into V042), live member-ID check endpoint.
Status: V042 ✅ applied to prod 12-02 (verified, archived) + browser-checked on dev (EN/中文, mobile). jest 1170 green. PR #63 open; feedback changes not committed. Next: merge → apply V042 immediately → test run on `/gala/gala-2027-test`.

### 12-01 UTC — Renewal confirmation email + webapp email transport fixed
Changed: First live Stripe renewal (A0201, 2027-03-31→2028-03-31) sent no email: SWA lacked `GAS_WEBHOOK_URL`, error swallowed. `sendEmail` now falls back to `config.SheetsWebhookUrl`; fulfillment failures → App Insights; NEW `templates/renewal.ts` (warm bilingual, before → now, plan, receipt) + `registry-renewal.ts` previews.
Status: jest 1148 + tsc + build green. Next: merge → resend A0201's confirmation by hand; consider setting `GAS_WEBHOOK_URL` in SWA too.
