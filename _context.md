### 12-02 UTC — Family renewal emails say who paid and how much
Changed: `notifyFamilyRenewal` passes `payment {amount, paidOn, method}`; every relative's copy shows "<payer> paid $X on <date>" (EN+中文) + subject "— paid by <payer>"; payer's renewal email lists everyone covered. Roster names/IDs now HTML-escaped (`esc`).
Status: jest 1164 + tsc + build green. Next: log EVERY send in `notification_log` (welcome/renewal/receipt/gala bypass it) + per-member Emails view; Reply-To a membership@ Google Group instead of CC admin@.

### 12-02 UTC — Family members can only renew on the Family plan
Changed: A0001 (family B078, 2 people) paid $30 Individual and the trigger renewed BOTH members (+$20 upgrade later → correct $50 total, no fix needed). Rule in `lib/membership/family-plan.ts`: 2+ members sharing a FamilyID → 'family' only. `/join` shows only Family + bilingual note (`familyMemberCount` on `/api/members/me`, best-effort); `/api/payments/submit` 409s `family_plan_required` before any submission. Keyed on shared FamilyID, not `Type` (data inconsistent).
Status: jest 1172 + tsc + build green; 89 active members affected. Next: merge; PR #62 still pending + A0201 manual resend.

### 12-01 21:30 UTC — Gala: full confirmation to everyone in the group + V041 applied
Changed: V041 applied + verified; `gala-2027` hidden (draft) pending test run; schema snapshot + integration DDL regenerated. New `MIGRATION_V042` (`gala_attendees.email`), optional guest email on the form, `galaRecipients()` mails registrant + every guest (typed email, else member on-file) the full confirmation in parallel; guest notice template replaced by `gala_guest_confirmation`.
Then tester feedback: seats hidden unless ≤20, time/venue/highlights on page + email (folded into V042), live member-ID check endpoint.
Status: V042 ✅ applied to prod 12-02 (verified, archived) + browser-checked on dev (EN/中文, mobile). jest 1170 green. PR #63 open; feedback changes not committed. Next: merge → apply V042 immediately → test run on `/gala/gala-2027-test`.
