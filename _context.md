### 12-02 UTC — Email transport: Apps Script → Azure Communication Services (Phase 1)
Changed: `lib/email/transport/{gas,acs,index}.ts` behind `EMAIL_TRANSPORT` (default `gas` = no behaviour change); ACS sends from `EMAIL_FROM`, Reply-To admin@, generated text part (`html-to-text.ts`), no tracking; slow-but-accepted = sent (no double mail). `MIGRATION_V043` adds `notification_log.provider/provider_message_id` (code tolerates it unapplied); `/admin/emails` shows "via".
Status: jest 1223 + tsc + lint + build green; ACS NOT live — no Azure resource/DNS yet, V043 not applied. Next: Phase 0 (ACS resource, mmrunners.org SPF/DKIM/DMARC in Squarespace, quota raise), apply V043, set SWA settings, flip `EMAIL_TRANSPORT=acs`.

### 12-02 UTC — Every webapp email logged + /admin/emails
Changed: `sendEmail` logs sent/failed rows to `notification_log` (subject only; `skipLog` for `sendTracked`; FK miss → NULL MemberID). New admin page `/admin/emails` (server component, `isAdmin`) + `lib/db/email-log.ts` + `lib/email-log-format.ts` (UTC→NY).
Status: jest 1200 + tsc + build green; signed-out redirect verified, signed-in view not browser-checked. Next: log Flask sends too; Reply-To a membership@ Google Group.

### 12-02 UTC — Family renewal emails say who paid and how much
Changed: `notifyFamilyRenewal` passes `payment {amount, paidOn, method}`; every relative's copy shows "<payer> paid $X on <date>" (EN+中文) + subject "— paid by <payer>"; payer's renewal email lists everyone covered. Roster names/IDs now HTML-escaped (`esc`).
Status: jest 1164 + tsc + build green. Next: log EVERY send in `notification_log` (welcome/renewal/receipt/gala bypass it) + per-member Emails view; Reply-To a membership@ Google Group instead of CC admin@.
