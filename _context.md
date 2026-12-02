### 12-02 UTC — ACS email: V043 applied, existing Azure resources found, sender = admin@
Changed: V043 verified applied. Found March resources (`mmr` email service + `mmrunners.org` domain, `mmr-comm`) — reused, not recreated; added sender `admin` ("Misty Mountain Runners"). CLAUDE.md now lists the exact Squarespace DNS records.
Status: domain unverified (no DNS yet); `mmr-comm` linked only to the Azure test domain; email still via GAS. Next: teammate adds DNS → verify → link domain → quota request → SWA settings → `EMAIL_TRANSPORT=acs`.

### 12-02 UTC — Email transport: Apps Script → Azure Communication Services (Phase 1)
Changed: `lib/email/transport/{gas,acs,index}.ts` behind `EMAIL_TRANSPORT` (default `gas` = no behaviour change); ACS sends from `EMAIL_FROM`, Reply-To admin@, generated text part (`html-to-text.ts`), no tracking; slow-but-accepted = sent (no double mail). `MIGRATION_V043` adds `notification_log.provider/provider_message_id` (code tolerates it unapplied); `/admin/emails` shows "via".
Status: jest 1223 + tsc + lint + build green; ACS NOT live — no Azure resource/DNS yet, V043 not applied. Next: Phase 0 (ACS resource, mmrunners.org SPF/DKIM/DMARC in Squarespace, quota raise), apply V043, set SWA settings, flip `EMAIL_TRANSPORT=acs`.

### 12-02 UTC — Every webapp email logged + /admin/emails
Changed: `sendEmail` logs sent/failed rows to `notification_log` (subject only; `skipLog` for `sendTracked`; FK miss → NULL MemberID). New admin page `/admin/emails` (server component, `isAdmin`) + `lib/db/email-log.ts` + `lib/email-log-format.ts` (UTC→NY).
Status: jest 1200 + tsc + build green; signed-out redirect verified, signed-in view not browser-checked. Next: log Flask sends too; Reply-To a membership@ Google Group.
