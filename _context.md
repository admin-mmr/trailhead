### 12-02 UTC — Every webapp email logged + /admin/emails
Changed: `sendEmail` logs sent/failed rows to `notification_log` (subject only; `skipLog` for `sendTracked`; FK miss → NULL MemberID). New admin page `/admin/emails` (server component, `isAdmin`) + `lib/db/email-log.ts` + `lib/email-log-format.ts` (UTC→NY).
Status: jest 1200 + tsc + build green; signed-out redirect verified, signed-in view not browser-checked. Next: log Flask sends too; Reply-To a membership@ Google Group.

### 12-02 UTC — Family renewal emails say who paid and how much
Changed: `notifyFamilyRenewal` passes `payment {amount, paidOn, method}`; every relative's copy shows "<payer> paid $X on <date>" (EN+中文) + subject "— paid by <payer>"; payer's renewal email lists everyone covered. Roster names/IDs now HTML-escaped (`esc`).
Status: jest 1164 + tsc + build green. Next: log EVERY send in `notification_log` (welcome/renewal/receipt/gala bypass it) + per-member Emails view; Reply-To a membership@ Google Group instead of CC admin@.

### 12-02 UTC — Family members can only renew on the Family plan
Changed: A0001 (family B078, 2 people) paid $30 Individual and the trigger renewed BOTH members (+$20 upgrade later → correct $50 total, no fix needed). Rule in `lib/membership/family-plan.ts`: 2+ members sharing a FamilyID → 'family' only. `/join` shows only Family + bilingual note (`familyMemberCount` on `/api/members/me`, best-effort); `/api/payments/submit` 409s `family_plan_required` before any submission. Keyed on shared FamilyID, not `Type` (data inconsistent).
Status: jest 1172 + tsc + build green; 89 active members affected. Next: merge; PR #62 still pending + A0201 manual resend.
