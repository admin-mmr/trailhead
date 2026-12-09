# Claude Project Instructions for Trailhead

**Repo:** MMR Trailhead — multi-service monorepo (running club management system).
**Services:** `web-apps/mmr-webapp/` (Next.js+Auth), `photo-manager/` (Python+Flask), `basecamp/` (Sheets sync), `db/` (MySQL), `mmr-admin/` (Flask admin).
**Stack:** Frontend: Next.js 14+, TypeScript, Tailwind, NextAuth | Backend: Python 3.9+, Flask, pandas, cv2, dlib | DB: MySQL 5.7+ (Azure) | APIs: Sheets, Drive, NYRR | Deploy: Azure Static Web Apps, GitHub Actions.

**⚠️ MySQL 5.7+ constraint:** No `IF NOT EXISTS` in ALTER TABLE, CREATE INDEX; no multi-clause ALTERs. Use simple single-operation statements only. Check INFORMATION_SCHEMA before conditional ops.

**_context.md:** Format: `### MM-DD HH:MM UTC — title` + 3 lines max (`Changed: X. Status: Y. Next: Z.`). Insert at top (newest first). Trim to 3 sessions; move excess to `_context_archive.md`.
## ROLE: Code architect for this monorepo
- Review code, debug (GitHub Actions, deployments, configs), design schemas/APIs, optimize Python pipelines, refactor.
- **Do NOT:** `git push`, commit without explicit request, destructive git ops, unvetted architectural suggestions.

## WORKING STYLE
- **Before major work:** Clarify ambiguities → AskUserQuestion + TodoWrite + read SKILL.md files.
- **Code reviews:** Strengths + issues + diffs. **Debugging:** Error message first → git status/log → config → test.
- **File creation:** Save to `/sessions/zen-vibrant-galileo/mnt/trailhead/` (workspace). No standalone .md docs; update CLAUDE.md or _context.md instead. **NEVER create standalone docs automatically—ask first.**

## CODE HEALTH
**Hard rule:** Flag files >400 lines (Python >400, TS/React >300, SQL >200). At task end: `📏 file.py is now N lines — recommend splitting. Want me to do it?` Then split with todo list + test via `test_imports.py`.
**Naming:** `api_<domain>.py` (routes), `helpers.py`/`db.py` (utils). Thin orchestrator (`app.py`).

## SHARED PYTHON MODULES
Edit in `basecamp/python/` FIRST (source of truth): `sync_engine.py`, `nyrr_api.py`. CI auto-copies to `mmr-admin/`. Local: sync via `./scripts/sync-shared-modules.sh`, test via `python3 mmr-admin/test_imports.py`, commit source file.

## ENV & SECRETS
**macOS Keychain only** (not `.env`). Retrieve: `security find-generic-password -s <service> -w`. Run Python: `source load-env.sh && python3 script.py`. Debug: check Keychain entry exists before creating .env files.

## BUILD VERIFICATION
Run: `npm run build 2>&1 | tail -n 50`. Announce attempt → Show raw error (not paraphrased) + diagnosis + fix. Apply → retest. **Max 5 attempts:** Print summary table, then ask "How to proceed?"

## SHEETS SYNC ARCHITECTURE (04-04 cleanup complete)
**Current Implementation:** Batched UPSERT via `sync_config.py` + `sync_engine.py` (source of truth in `basecamp/python/`).
- Routes: `api_sheets_sync_routes.py` (Flask endpoints, `/api/sync/*`)
- Job management: `sync_jobs.py` (in-memory + MySQL fallback for persistence)
- Runners: `sync_runners.py` (6 export/import operations + full_sync orchestration)
- GAS integration: `api_sheets_diags.py` (webhook wrapper with retry logic)

**MySQL Procedures (all active):**
- `generate_member_id()` — Auto-generate sequential IDs on member create
- `sp_admin_update_member_status()` — Admin override with audit trail
- `sp_error_summary_report(days_back)` — Error dashboard trends
- `sp_link_transaction(tx, memberID, type, amount, submissionID)` — Creates payment + updates gmail_transactions (5 params, no admin)

## PAYMENT API (api_payments.py) — REBUILT 04-04
**Architecture:** Pure MySQL, no Sheets sync. Three action modes: autoguess, manual approval, admin operations.
- `GET /api/payments/dashboard` — Counts (pending submissions, unmatched gmail, approved/rejected/errors)
- `GET /api/payments/pending-submissions` — List pending submissions (with search)
- `GET /api/payments/unmatched-gmail` — List unmatched Gmail transactions
- `POST /api/payments/autoguess-all` — Scan unmatched → attempt auto-match (membership renewal logic)
- `POST /api/payments/manual-approve` — Admin picks memberID + gmail_tx → create payment
- `GET /api/payments/submissions-for-member/<memberID>` — Pending submissions for member
- `GET /api/payments/gmail-matching-candidates/<memberID>` — Filtered gmail matches by name
- `GET /api/payments/search-members?q=` — Search members by name/email/ID

**Autoguess Logic:**
1. Extract memberID from gmail memo (regex: `\bA\d{4}\b`)
2. If found: Check renewal period (config table) + amount matches ($30 indiv, $50 family) + pending membership submission exists
3. If no memberID: Try partial name match against all pending membership submissions
4. Create payment via `sp_link_transaction(tx, memberID, 'Membership', amount, submissionID|NULL)`
5. Triggers auto-update: members (status→active, expiration+1yr), submissions (status→approved), gmail_transactions (notes synced)

**Manual Approval:** Admin enters memberID + select gmail_tx → create payment with auto-linked submission (if pending membership exists)

**Renewal Period:** Stored in config table (`renewal_start_date`, `renewal_end_date`). Set before running autoguess.

**Batch Sizing:** BATCH_SIZE=300 (MySQL inserts, GAS API calls). Configurable in `sync_config.py` line 26.

## STRIPE PAYMENTS (webapp) — shipped 07-20, LIVE MODE (verified 11-30)
**Flow:** `/join` + `/donate` card option → `POST /api/payments/stripe/checkout` (amount from config: `IndividualPrice`/`FamilyPrice`/`FamilyUpgradePrice`; donations from submission) → hosted Checkout → `POST /api/payments/stripe/webhook` (signature-verified) → `stripe_events` idempotency guard → `gmail_transactions` ledger row (`TransactionNumber`=payment_intent) → `sp_link_transaction` (anonymous donations: direct `payments` insert) — one DB transaction.
**Test vs live (V035):** mode = Stripe `event.livemode`, stamped everywhere: `PaymentMethod` = `'Stripe'` (live) vs `'Stripe (TEST)'`, memo prefixed `TEST —`, `stripe_events.livemode` 1/0. Reports/reconciliation MUST filter `PaymentMethod != 'Stripe (TEST)'` — use `payment_helpers.exclude_test_payments(alias)` in Python (wired into `api_sync_membership`, `api_audit_members`); `sp_reconcile_member_payments` + `sp_renewal_audit` filter it in SQL as of V036. Per-transaction lookups (`payment_matching`, autoguess, listings) deliberately do NOT filter — they resolve a specific tx and the admin panels label the mode. Members see amber test-mode banner (driven by `GET /api/payments/stripe/mode` ← key prefix) on join/donate/success pages — disappears automatically with live keys.
**Fulfillment emails (07-29):** webhook calls `lib/payments/fulfillment-email.ts` AFTER commit — new member (active, no `password_hash`/`google_sub`/`microsoft_sub`) → welcome email w/ member ID + expiration + receipt + **Set My Password** link (`/auth/forgot-password?email=…`, deliberately tokenless: welcome mail CCs admin@mmrunners.org); renewal/upgrade + donations → `sendPaymentConfirmationEmail`. Never throws — a mail failure must not 500 the webhook and make Stripe retry a banked payment. Test-mode money gets a `[TEST]` subject prefix + amber in-email banner. ⚠️ Email dates MUST go through `formatLongDate()` (lib/date.ts) — `new Date('2027-03-31')` is UTC midnight and renders a day early west of Greenwich.
**Fulfillment gate:** test events are acknowledged but IGNORED (`stripe_events.status='ignored_test_mode'`) unless SWA setting `STRIPE_ALLOW_TEST_FULFILLMENT=1` (pilot only — REMOVE at go-live).
**Go-live runbook:** 1) Stripe dashboard → live mode → create webhook endpoint for `checkout.session.completed` at `<site>/api/payments/stripe/webhook` → copy live `whsec_`. 2) `az staticwebapp appsettings set --name mmr-webapp --resource-group mmr-resources --setting-names STRIPE_SECRET_KEY=<real sk_live_ value> STRIPE_WEBHOOK_SECRET=<real whsec_ value>` — ⚠️ paste the ACTUAL values; the `…` placeholders in this runbook have twice been pasted literally into Azure (07-28 `sk_live_?`, 07-29 7-char `whsec_…`), which silently breaks signature verification with no error until a real payment fails. After setting, re-read with `az staticwebapp appsettings list` and check the value LENGTHS (sk ≈107, whsec ≈38+). 3) `az staticwebapp appsettings delete --name mmr-webapp --resource-group mmr-resources --setting-names STRIPE_ALLOW_TEST_FULFILLMENT` 4) Verify `GET /api/payments/stripe/mode` returns `{"testMode":false}` and banner is gone. Local dev keys in Keychain: `MMR_STRIPE_SECRET_KEY`/`MMR_STRIPE_WEBHOOK_SECRET` (see `start-dev.sh`).

## MEMBERSHIP EXPIRATION & RENEWAL MAIL — V038 (07-30, ✅ APPLIED — verified in `schema_migrations` 07-30)
**Expiration is now ROLLING, not a fixed club year.** The rule is `GREATEST(current_expiration + N years, anchor + N years)` where N = config `MembershipRenewalYears` and the anchor is the payment date (today for previews). On-time renewers are unchanged in effect (2027-03-31 → 2028-03-31); a LAPSED member is no longer snapped back to the club year end and instead gets a full year from their payment date.
**Single source of truth = SQL `fn_next_expiration(base, anchor, years)`** (DETERMINISTIC NO SQL — Azure MySQL leaves `log_bin_trust_function_creators` OFF, so anything else is rejected at CREATE time). `lib/membership/expiration.ts` is a deliberate MIRROR for previews/emails only; the parity cases in `__tests__/lib/membership-expiration.test.ts` pin the two together — **change both or neither**.
**⚠️ `Expiration` is write-protected** by trigger `members_before_update`: any write needs `SET @internal_proc = 1` around it. Renewals go through `trg_payments_sync_membership_only` (family MAX as the base so no relative loses coverage; **lifetime members are skipped** — the pre-V038 version overwrote their 2126-03-31 with the club year end).
**⚠️ `sp_reconcile_member_payments` is the trap.** Pre-V038 it force-set `Expiration = config.MembershipYearEnd` for everyone paid since `MembershipCollectionStart` — under a rolling rule that walks renewed members BACKWARDS. It now targets `payment_date + N years` and is `GREATEST`-guarded, which makes it idempotent (re-deriving from the member's *current* date would grant another year every run) and incapable of shortening a membership. `config.MembershipYearEnd` is KEPT — the audit paths compare with `>=` against it, which stays correct.
**Renewal reminders:** 5 contiguous day-bands in `lib/membership/renewal-stages.ts` — T60 (46…75), T30 (15…45), T7 (0…14), LAPSED_14 (−21…−1), FINAL_45 (−75…−22); outside those, nothing is sent. **Bands, not exact days, because the job is weekly** — an exact-day rule would miss ~6 of 7 members. No backfill: a member first seen in T30 gets T30 only. Cadence lives in code; the workflow only decides how often we look (Tue 15:00 UTC, `.github/workflows/renewal-reminders.yml` → `POST /api/jobs/renewal-reminders`). SWA has no scheduler, hence GitHub Actions.
**Idempotency = `notification_log.dedupe_key` UNIQUE** (`renewal:<MemberID>:<expiration>:<stage>`). `sendTracked` CLAIMS the row before sending; a failed send NULLs the key so the next run retries (MySQL allows many NULLs under UNIQUE). The key includes the expiration, so renewing starts a fresh cycle with no cleanup.
**⚠️ Per-run cap (`config.RenewalReminderMaxPerRun`, 150).** All 408 active members share one expiration date, so every band opens for all of them in the same week; club mail goes through GAS on top of Gmail's daily quota. A capped run just continues next week (bands are ≥15 days wide). `config.RenewalRemindersEnabled=0` is the no-deploy kill switch.
**Family mail:** a family membership payment now emails EVERY member (`notifyFamilyRenewal`, payer skipped — they get the receipt), and adding someone to a family emails everyone the full grouped roster (`notifyFamilyRosterChange`). One personalised copy each, never one email addressed to the household — that would disclose members' addresses to each other. Family grouping lives in Flask, templates live in the webapp, so `mmr-admin/webapp_notify.py` POSTs to `/api/notifications/family-updated` rather than duplicating bilingual HTML in Python. Hooked into `add-member` + `upgrade-and-add`; `assign-family-id` deliberately not (it adds nobody).
**`JOB_SECRET`** gates `/api/jobs/*` and `/api/notifications/*` (bearer, SHA-256 constant-time compare, **denies when unset** so a misconfigured deploy is closed). Both prefixes MUST stay `tier: 'public'` in `lib/access.ts` — a session tier 307s the cron to `/login`, which returns 200 HTML and looks like success while sending nothing. Set it in GitHub Actions secrets AND `az staticwebapp appsettings set --name mmr-webapp --resource-group mmr-resources --setting-names JOB_SECRET=<real value>` — paste the ACTUAL value.
**Email templates:** stay as typed TS functions in `lib/email/templates/` (reviewable in PRs, no untrusted HTML). `lib/email/registry.ts` is the one list of every template + `email_type` + sample data; `GET /api/admin/email-preview` (admin-only, `?id=` to render) is how non-developers read the copy before it ships. Adding a template = function + barrel export + registry entry; the registry test fails CI if an `email_type` has no entry.

## COMMUNITY POLL SERVICE (webapp) — built 07-30, ⚠️ MIGRATION V039 NOT YET APPLIED
**Purpose:** a general, reusable club poll. First use case = the website design vote (`slug='website-design-2026'`, 11 options: current + A–J).
**Schema (`MIGRATION_V039`):** `polls` (mode `single|top3`, status `draft|open|closed`, `results_visibility` `after_vote|public|admin`, `voter_check` `member|open`) → `poll_options` → `poll_ballots` → `poll_ballot_choices`. ⚠️ **V039 is written but NOT applied** — run `gh workflow run run-db-migrations.yml --ref main -f migration_version=V039`, then verify against the DB and regenerate `db/schema_snapshot.sql`. Until it runs, `/poll/*` returns a clean 500.
**Files:** `lib/db/polls.ts` is a **barrel** over `lib/db/polls/{types,read,vote}.ts` (same pattern as `lib/email/templates.ts` — keeps every file under the 300-line rule, zero caller churn). Routes: `GET /api/poll/[slug]`, `POST /api/poll/[slug]/vote`, `GET /api/poll/[slug]/results`. Pages: `/poll/[slug]`, `/poll/[slug]/results`. Client-safe literals in `lib/poll-shared.ts` (never import a *value* from `lib/db/polls*` into a client component — mysql2 breaks the browser bundle).
**Vote integrity — no login by design.** `/poll` + `/api/poll` are `tier: 'public'` in `lib/access.ts`; the voter is identified *inside the handler* by MemberID + last name via `resolveVoter()`, checked against `members`. One ballot per member is enforced by the UNIQUE key `uq_ballot_poll_member`, NOT by a read-then-write — concurrent submits cannot both insert. Re-voting replaces the choices under the same ballot row. `poll_ballot_choices` has UNIQUE on both `(ballot_id, rank_pos)` and `(ballot_id, option_id)`, so a malformed ballot is a DB error rather than a skewed tally.
**Deliberate choices worth keeping:** wrong-name and unknown-ID return the *same* message (no MemberID enumeration); option codes are mapped against that poll's own options before the transaction opens, so a forged code writes nothing; comments surface on the results page but `MemberID` never leaves the DB; IPs are stored only as a salted SHA-256 (`AUTH_SECRET` is the salt). For an `open` poll `MemberID` is NULL — NULLs are distinct in a UNIQUE index, so that path uses `insertId` rather than re-reading "the newest ballot", which would race between concurrent voters.
**Never wrap `members.MemberID`/`LastName` in `LOWER()`/`TRIM()`** — both are `utf8mb4_unicode_ci` (already case-insensitive) and the column is indexed; trim the input in JS instead. Same rule as `nyrr_event_runners.runner_name`.
**Full-length previews (`MIGRATION_V040`):** the poll card image is only the hero, so each option links to its real scrollable mockup via `poll_options.detail_path`. The ten mockups are served as plain static HTML from `web-apps/mmr-webapp/public/mockups/*.html` (their `img/` refs were rewritten to `/images/` so they reuse the assets the app already ships — do not re-add a `public/mockups/img/` copy). `current` points at `/`. ⚠️ `detail_path` is a DB-sourced href: it MUST go through `safeLinkOrNull()` (`lib/safe-url.ts`), which accepts same-origin paths *and* absolute http(s) but rejects `javascript:`/`data:`/protocol-relative — `isSafeHttpUrl` alone rejects relative paths, which is why `isSafeSitePath` exists. The link is a SIBLING of the select `<button>`, never a child: an `<a>` inside a `<button>` is invalid HTML.
**Board design pack (not in the repo):** ten homepage mockups + PDFs + comparison docx live in `~/Desktop/MMR-design-review/`. Key research finding, applied to all ten: peer club **newbeerunning.org** shows both languages **inline and stacked** ("Home 主页") rather than behind a toggle, and leads the home page with dated events — our site does neither. Doing that alone is ~1 day and is worth shipping regardless of which design wins.
**⚠️ This shipped as V038 first and had to be renumbered.** Main's renewal work took V038 in parallel and it was applied + archived to `db/archive/` before this branch merged, so git saw no path collision — the clash was invisible in the diff. Had it merged, the self-registering INSERT would have bumped the renewal migration's audit row while creating no poll tables. **Always re-query `schema_migrations` immediately before pushing, not just when writing the file.**
## GALA REGISTRATION (webapp) — built 12-01, V041 ✅ APPLIED 12-01
**Replaces** the Google Form + Zelle/Venmo + one-by-one reconciliation. Page `/gala/[slug]` (first event `gala-2027`), API `/api/gala/[slug]/{cart,checkout,waitlist,resume-link,order-status}`, both `tier: 'public'` (non-members register too). **As of 12-01 `gala-2027` is `status='draft'` (hidden, 404) until the test run on `gala-2027-test` is done — reopen via `/admin/gala` "Show page".**
**Model = a cart.** `gala_orders.status`: `draft` (saved, holds no seats) → `checkout` (live Stripe session, holds seats for `CHECKOUT_HOLD_MINUTES`=31) → `paid` (set ONLY by the webhook) | `waitlist` (full, no money). **Unpaid = not registered.** Drafts are kept until `event_date`, then purged lazily on the next cart GET (no scheduler). Guests added after paying become a top-up order (`parent_order_id` → root).
**Identity:** session cookie wins; otherwise an anonymous resume token (`x-gala-token` header). Tokens live in `gala_order_tokens` (SHA-256 only, pointing at the ROOT order); the draft email and every payment reminder mint one, and older links keep working. Never from the request body.
**Pricing:** per attendee — member price only when MemberID + last name match an `active`/`lifetime` member (`lib/db/gala/members.ts`, one `IN (...)` query, name compared in JS — no `LOWER()` on the column). Everyone else pays the non-member price; a typo costs $10 and never blocks. Prices live on `gala_events`, are re-verified at checkout (a lapsed member drops to non-member) and frozen onto `gala_attendees`. `cartTotals()` in `lib/gala-shared.ts` is the one pricing function (client preview + server), in integer cents.
**Matching is by construction.** The order id exists before payment and rides in Checkout `metadata.galaOrderId`; the webhook's `paymentType='Gala'` branch calls `fulfillGalaOrder()` inside the same transaction as the `stripe_events` guard + ledger row. It requires `stripe_session_id` to match (a forged/stale order id is refused) and `amount_total === total`, then writes **two `payments` rows** against the one ledger row: `'Gala Ticket'` and, if > 0, `'Donation'` (that is how the extra contribution reaches the donation records). Neither type contains "membership", so the renewal trigger never fires. A refusal is acknowledged 200, recorded as `stripe_events.status='gala_<reason>'` and sent to App Insights — **money was taken, so check those rows if a payer says they weren't registered.**
**⚠️ Editing a `checkout` order must expire the Stripe session first** (`reopenCheckout` in `lib/gala/stripe.ts`); if Stripe says the session is `complete`, the edit is refused (409 `payment_processing`). Never release seats on the clock alone.
**Test run (rehearsal) = `gala_events.is_test = 1`**, seeded as `gala-2027-test` → share `/gala/gala-2027-test`. Same form and rules, but: a striped sticky "测试版 TEST RUN" banner on every screen, the pay button calls `/test-pay` (simulated: `checkout → paid` with `payment_intent_id='TEST-NO-PAYMENT'`, **no `payments`/ledger rows, no Stripe**), emails carry `[TEST]` + banner, guest-member notices are suppressed, and a feedback box writes to `gala_feedback`. Guards are layered: `/checkout` refuses test events, `/test-pay` + `/feedback` 404 on real events, `completeTestOrder` re-checks `is_test` in SQL, and `fulfillGalaOrder` refuses a Stripe payment against a test event. When testing is over: `UPDATE gala_events SET status='draft' WHERE slug='gala-2027-test'` (hides it; data kept for review).
**Tester feedback 12-01 (also V042):** seats left are shown only at ≤ `GALA_LOW_SEATS` (20) — a big number makes people wait; `gala_events.start_time/end_time/venue_name/venue_address/highlights_url` show in the page header (`EventHeader.tsx`, Maps link) and the confirmation email (`highlights_url` goes through `isSafeHttpUrl` in `rowToEvent`; edit these in SQL, no admin UI); member ID + last name are checked LIVE as typed via `POST /api/gala/[slug]/check-members` (returns only a check per row, unknown ID and wrong name both `unverified`; debounced + cached per pair in `useMemberChecks`), so a mismatch shows its warning and the non-member price before saving. Save + checkout still re-check.
**Bilingual errors:** `GalaError(status, { en, zh }, code)` → JSON `{ error, errorZh, code }`; the page shows the one matching the site language. Add both strings for any new error.
**Admin page `/admin/gala`** (server-side `isAdmin` check; APIs `/api/admin/gala/*` re-check with `requireAdmin()`): real + test event tabs, stats (paid people/members, seats, money split tickets vs donations, unpaid/waitlist/expired), every order with attendees, search + status filter, paid-attendee CSV, tester feedback. ⚠️ `/api/admin` is `active` at the edge, so an admin whose own membership is inactive (e.g. admin@ = A0444) gets 307'd.
**Closing (three levers):** `registration_closes_at` (UTC DATETIME, edited in NY time) = **SOFT close**: no new carts after it, but a draft whose `created_at` is BEFORE it may still be edited and paid until the event day (`canPayOrder()` in `event.ts` is the single rule). "Close now" sets it to now and can email every payable draft. **HARD close** (`status='closed'`, `hardCloseRegistration()`): status first, then Stripe `sessions.expire` on every open payment page, then all unpaid → `expired`. A session Stripe reports as already `complete` is left alone and `stripe_session_id` is kept on expired orders, so money taken in that instant still books. Reopen = PATCH `status:'open'`; expired orders stay expired. `gala_orders.created_at` is a UTC **DATETIME** on purpose (a TIMESTAMP would shift with the session time zone and break the comparison).
**Payment reminders:** `sendPayReminders()`: only drafts that `canPayOrder`, 12 h cooldown per order unless forced, 60 per click (response says how many remain). Nothing is sent after a hard close.
**One person, one seat (real events only; test events allow repeats):** no duplicate MemberID or full name (trimmed, case-insensitive) within a cart or against other paid / live-checkout orders. The cross-order check runs inside the checkout transaction AFTER the event-row lock, so two simultaneous checkouts can't both pass. Same-name strangers are told to add a middle name or initial.
**Decided 12-01:** club absorbs card fees; no Zelle/Venmo; no refunds for now; **everyone in the group gets the full confirmation** (12-01, `MIGRATION_V042` — `gala_attendees.email` — ✅ APPLIED 12-02 directly to prod before merge, file in `db/archive/`): registrant + each guest at the optional email typed on the form, else a member guest at their on-file address by VERIFIED MemberID (`galaRecipients()` in `lib/gala/notify.ts`), one copy per address, sent in parallel because the webhook awaits it. Guest copies are `gala_guest_confirmation`, say who registered them and have no manage button. A test run mails typed tester addresses but never a member's on-file one. **Cancellations + refunds (12-04, `MIGRATION_V044` — ✅ APPLIED 12-04 17:15 UTC directly to prod before merge, file in `db/archive/`):** a PAID registrant may remove guests or cancel everything from the gala page until `gala_events.cancel_deadline` (UTC; **NULL = off**, set in `/admin/gala`). Refund = tickets − `GALA_REFUND_FEE` ($5) **once per cancellation**, never below 0; **the extra contribution is never refunded**. `cancelRegistration()` (`lib/db/gala/cancel.ts`) marks `gala_attendees.cancelled_at` (rows kept, seats freed at once) and writes `gala_refunds` rows `pending` in ONE transaction; Stripe is called AFTER commit (`lib/gala/refunds.ts`), one refund per paid order/payment intent (`allocateRefund` takes the fee from the largest). A Stripe failure stays `failed` with a Retry button in `/admin/gala`; retry checks Stripe for `metadata.galaRefundId` first, so it can't refund twice. Refunds are NOT in `payments` (`chk_payments_amount_nonnegative`) — finance must net `gala_refunds`. **Every attendee query must filter `cancelled_at IS NULL`** (seats, duplicates, emails, CSV, stats). Test events: refunds `simulated`, no Stripe. **Editing a paid registration (12-04, `MIGRATION_V045` — ✅ APPLIED 12-04 18:51 UTC, file in `db/archive/`):** one edit (a top-up order) may add AND remove guests; removals are stored in `gala_order_removals` and only take effect when the edit is paid/settled. `changeTotals()` (`lib/gala-refunds-shared.ts`, used by preview, save, checkout and settle) nets them: **net > 0 → pay the difference (+ donation), NO $5 fee; = 0 → settles instantly, no Stripe; < 0 → refund difference − $5** (no donation allowed on a refund edit). `settleIfNoPayment()` (`lib/gala/settle.ts`) handles even/refund edits from `/checkout` + `/test-pay`; the edit is recorded paid with `total=0` and `credit_amount` = removed value reused for the added guests (stats count tickets as `ticket_total − credit_amount`). A refund edit needs `canCancelNow`; an even/pay swap only needs registration open. Free renaming of a paid guest is still not built (swap instead). **Finding a registration:** a signed-in member sees their order even if it was made signed-out (root matched by the registrant attendee's verified MemberID). Non-members have no login — `POST /api/gala/[slug]/find-registration {email}` (`sendAccessLink()` in `lib/gala/notify.ts`) mints a fresh `resume` token and emails it ONLY to the registrant address on file, throttled by `resume_email_sent_at` (10 min); the response is always `{ok:true}` so it can't reveal who registered. Email type `gala_access_link`.
**"Event registration" links (12-05):** `getOpenRegistrations()` (`lib/db/gala/listing.ts`) = real events with `status='open'`, `is_test=0`, before `registration_closes_at`; rendered by `components/events/EventRegistrations.tsx` as a band under the home hero and cards at the top of the portal dashboard grid. **Showing the page in `/admin/gala` is what publishes the link** — a draft/test/closed event never appears. The home page is ISR (`revalidate = 3600`), so admin PATCH (status/closesAt) and soft/hard close call `revalidatePath('/')`. The **navbar** shows a gold pill for the first open event (`shortEventLabel` → "Gala 2027" / "2027 年会报名"; visible on mobile outside the hamburger) via `getOpenRegistrationsCached` (`unstable_cache`, 5 min, tag `open-registrations` — the same admin actions call `revalidateTag`), because the navbar renders on every page. **Login is NOT required to register**; Login buttons now send `/login?from=<current path>` so signing in from the gala page returns there (`/auth/complete` re-validates `from` with `isSafeSitePath`).
**My registrations & payments (12-05):** `/portal/registrations` (`tier: 'member'`, so a lapsed member still sees what they paid; sidebar "Registrations & Payments") — sections Event registrations (upcoming/past by NY date) · Membership (current status + payment history) · Donations. Data: `lib/db/my-history.ts`, every query takes the SESSION MemberID only. Registrant = `owner_member_id`, or a paid/cancelled order whose registrant row has the verified MemberID (an unpaid anonymous draft that typed someone's ID is never theirs); guest = listed by verified MemberID on someone else's paid registration — a guest never sees the payer's amounts and gets no manage link. Test events + `Stripe (TEST)` money excluded; gala tickets appear only as registrations, not payments. The dashboard's old payment card read nonexistent columns (`membership_type`/`paid_at`/`amount` vs `PaymentType`/`PaymentDate`/`Amount`) and showed "$undefined" — replaced by `RecentPayments`; `getPaymentHistory` deleted.
**Find my member ID (12-06):** public `/member-lookup` + `POST /api/member-lookup` / `/api/member-lookup/email` (both `tier: 'public'`). ⚠️ MemberID + last name is the only check behind poll votes and gala member pricing, so the page is **masked by design** (decided 12-06): a typed name (first + last, each ≥ 2 chars, either order, prefix match) shows the name + district + `A0••7`; a typed ID shows the ID + `W•• C•••`. The browser only gets an HMAC `ref` (`lookupRef()`, keyed by `AUTH_SECRET`); "Email me" re-runs the SAME query server-side and resolves the ref, so a forged ref sends nothing and no endpoint mails a typed MemberID. The full ID goes only to the address on file (`member_id_lookup` email, says it is also the sign-in email), once per 10 min per member (checked against `notification_log` sent rows); the reply shows a masked address. Per-IP limits in `lib/rate-limit.ts` are in-memory/per-instance — a speed bump, not a guarantee. Gala form links to it next to every member ID field. **Guest autocomplete** (name · ID · district) on the gala form is **signed-in members only** (`GuestMemberPicker` → `/api/members/search`, `member` tier; now multi-word + returns `district`). Per-event member status: `lib/my-event-status.ts` (registered › guest › waitlist › unpaid › none; cancelled = none) drives the dashboard card kicker and the "Open for registration" list on `/portal/registrations` (open events the member holds nothing live for).
**Self-serve "Add a family member" (12-08):** dashboard `FamilyCard` (`app/(member)/portal/_components/`) → `GET/POST /api/members/me/family` → `lib/db/family-self.ts`. Decided 12-08: an ACTIVE member with `Type='Family'` and a non-empty `FamilyID` (⚠️ 526 rows hold `FamilyID=''`, not NULL) adds a person who is **active at once**, no admin approval, capped at `FAMILY_MAX`=4 (re-checked under `SELECT … FOR UPDATE`). The new person inherits the adder's Status/Expiration/payment fields via a self-join UPDATE under `@internal_proc = 1` (same fields as Flask `add-member`), District defaults to the adder's, an `activity_log` row `member_family_add_self` is written, then `notifyFamilyRosterChange` emails the whole family (new person included — that is how they learn their ID). **Existing email = MOVED in** (decided 12-08) only if the typed first+last name matches the record (either order), it has no other `FamilyID`, and its Expiration is not later than the family's (lifetime included); otherwise `contact_admin`/`other_family` with no record detail. New records go through `createNewMember` (implicit COMMIT), so a lost cap race can leave a `pending` record.
**Not built:** admin roster/waitlist UI (query `gala_orders`/`gala_attendees` in the Data Browser), waitlist promotion, editing a paid guest's name.

## PROD LANDMINES FOUND 07-30 (unfixed — verify before trusting these subsystems)
**⚠️ `CALL generate_member_id()` causes an IMPLICIT COMMIT.** Wrapping the `createNewMember` sequence in START TRANSACTION / ROLLBACK does NOT undo it — a diagnostic on 07-30 left a real `members` row (A0667) plus 4 `member_log` rows in prod despite rolling back. Cleaned up, but never assume a rollback protects you around a stored-procedure call. To test that path safely, insert with a sentinel email and DELETE explicitly afterwards (remember `member_log` rows from the AFTER INSERT trigger).
**✅ Stripe is LIVE (verified 11-30).** SWA Production has `STRIPE_SECRET_KEY` = `sk_live_` (107 chars) and `STRIPE_WEBHOOK_SECRET` (38 chars); `STRIPE_ALLOW_TEST_FULFILLMENT` is gone; `/api/payments/stripe/mode` → `{"testMode":false}`. Stripe live endpoint **mmr-webapp-live** (`we_1UgdilBjzINsFFImccxoieRv`) → `https://my.mmrunners.org/api/payments/stripe/webhook`, `checkout.session.completed` only, Active. ⚠️ **No live payment has gone end-to-end yet** (0 deliveries as of 11-30) and the signing-secret value was not compared against SWA. If a member says they paid by card but did not renew, check that endpoint's Event deliveries for 400s first — a secret mismatch is the likely cause.
**⚠️ `JOB_SECRET` is missing** from SWA app settings, so `/api/jobs/*` and `/api/notifications/*` deny every call (fails closed by design) — renewal reminders from V038 send nothing until it is set in BOTH GitHub Actions secrets and the SWA settings.
**✅ App Insights is now wired up (07-31).** `lib/telemetry.ts` posts envelopes directly to the ingestion REST API with `fetch` — the `applicationinsights` SDK is deliberately NOT used (it pulls `@grpc/grpc-js`, which cannot compile for the edge runtime that Next builds `instrumentation.ts` for). `trackException()` is wired into `withApiHandler`, so unhandled API errors now reach `exceptions` with `cloud_RoleName = mmr-webapp`. ⚠️ There is **no automatic request/dependency instrumentation** without the SDK — MySQL timings are opt-in via `trackDependency()`. ⚠️ **Ingestion latency is ~2-4 minutes**; do not conclude telemetry is broken before waiting. ⚠️ `AbortSignal.timeout` is absent under jsdom, so it is feature-detected — referencing it unguarded threw before `fetch` and silently dropped every item.
**⚠️ Logout is POST-only — never a `<Link>`/GET (fixed 12-01).** `/api/auth/logout` was a GET behind a navbar `<Link>`; Next.js prefetches visible links in production, so every signed-in page render deleted `mmr_session` in the background. Symptom: navbar shows "Cathy · Active", then `/portal`, `/api/members/me` (so `/join` pre-fill) and every protected route 307 → `/login?why=no_cookie`. Use `components/auth/LogoutButton.tsx` (form POST, 303). `__tests__/lib/logout-no-link.test.ts` fails CI if any `href` points at the logout URL again. Middleware rejections are logged with a reason (`?why=` + App Insights `traces` "middleware rejected session", counts/lengths only).
**⚠️ Webapp email had NO transport until 12-01.** SWA app settings never had `GAS_WEBHOOK_URL`, so every `sendEmail` threw and the Stripe webhook swallowed it (first live renewal 12-01, A0201: paid + extended, no email). `lib/email/client.ts` now falls back to `config.SheetsWebhookUrl` — the same row Flask `webhook_client.py` uses — and `fulfillment-email.ts` reports failures via `trackException`. Renewals by existing members get `templates/renewal.ts` (bilingual inline, status BEFORE → NOW; "before" is read in the webhook transaction ahead of `sp_link_transaction`). A payment processed before the fix never re-sends on its own.
**Email transport — moving GAS → Azure Communication Services (12-02, Phase 1 merged in PR #68, NOT live).** Every webapp send goes `sendEmail` → `getTransport()` (`lib/email/transport/`), chosen by SWA setting `EMAIL_TRANSPORT` = `gas` (default, Apps Script/GmailApp — the rollback) | `acs` (`@azure/communication-email`, needs `ACS_CONNECTION_STRING` + `EMAIL_FROM`; `EMAIL_REPLY_TO` defaults to admin@). Flipping the setting restarts the app, no deploy. A missing setting throws → shows as a `failed` row in `/admin/emails`, never a silent fallback. ⚠️ An ACS send that is accepted but slow to settle (> `ACS_POLL_TIMEOUT_MS`, 15 s) counts as SENT on purpose — reporting it failed would make `sendTracked` release its claim and mail the member twice. `MIGRATION_V043` (`notification_log.provider`, `provider_message_id`) — ✅ APPLIED 12-02 16:39 UTC (verified in `schema_migrations` + INFORMATION_SCHEMA; file in `db/archive/`). Reads/writes of those columns still fall back on `ER_BAD_FIELD_ERROR`.
**Azure resources ALREADY EXIST (from the March attempt) — do not create new ones:** email service `mmr` (US data) with domains `AzureManagedDomain` + `mmrunners.org` (CustomerManaged); Communication Service `mmr-comm` (`mmr-comm.unitedstates.communication.azure.com`), which on 12-02 was linked ONLY to `AzureManagedDomain`. **Sender = `admin@mmrunners.org`, display "Misty Mountain Runners"** (sender username `admin` added 12-02; decided over a separate notifications@ because nobody signs in to these mailboxes, and replies should land in admin@ anyway). Read state with `az communication email domain show -g mmr-resources --email-service-name mmr -n mmrunners.org`.
**Remaining, in order:** 1) DNS in **Squarespace** (12-02: none of these existed, verification `DnsRecordsNotMatched`): TXT `@` `ms-domain-verification=3bfd049f-110e-4b7d-8be6-1104e8f2f25b`; TXT `@` `v=spf1 include:_spf.google.com include:spf.protection.outlook.com ~all`; CNAME `selector1-azurecomm-prod-net._domainkey` → `selector1-azurecomm-prod-net._domainkey.azurecomm.net`; CNAME `selector2-…` likewise; TXT `_dmarc` `v=DMARC1; p=none; rua=mailto:admin@mmrunners.org`. ⚠️ **Never paste Azure's suggested SPF** (`include:spf.protection.outlook.com -all`) — it omits Google and would hard-fail admin@'s own Gmail mail; one combined SPF record only. 2) Re-run verification (Domain, SPF, DKIM, DKIM2). 3) Link `mmrunners.org` to `mmr-comm`. 4) Raise the custom-domain sending quota (support request; needs a verified domain — defaults are below a 150-member renewal run). 5) SWA: `ACS_CONNECTION_STRING` (from `mmr-comm` keys), `EMAIL_FROM=admin@mmrunners.org`, then `EMAIL_TRANSPORT=acs`; re-read and check lengths. 6) Test to Gmail/Outlook/qq.com/163.com, check SPF/DKIM/DMARC pass. Phase 3 after a clean week = delete Flask `webhook_client*` email helpers (no callers), drop GAS `email_send`, retune `RenewalReminderMaxPerRun`. Non-email GAS (gmail-fetch Zelle/Venmo import, Sheets sync, old `gas/membership` OTP mail) is separate work.
**⚠️ Apps Script reports send failures as HTTP 200 + `{"ok":false,"error":…}` (found 12-08).** The GAS transport checked only the status, so a failed GmailApp send was logged `sent` in `notification_log` and nobody knew. `lib/email/transport/gas.ts` now parses the body and throws on `ok:false` (unparseable body still accepted). A `sent` row from before 12-08 does NOT prove delivery — check the Apps Script "Email Log" sheet / executions.
**Email send log (12-02):** every webapp `sendEmail` now writes a `notification_log` row (type, MemberID, recipient, subject, sent/failed + error — never the body). `sendTracked` passes `skipLog` because it writes its own deduped row. A MemberID that fails the FK (gala guest typo) is re-logged with NULL. Admins read it at **`/admin/emails`** (search by member ID or email; a member ID also matches mail to their address). `created_at` is UTC (DB time zone +00:00). Flask-sent mail (`webhook_client.py`) is NOT logged yet.
**Login triage shortcut:** a member whose `Status <> 'active'` is correctly redirected `/portal` → `/membership/inactive`, which reads to a tester as "login is broken". Check `SELECT MemberID,Status,Expiration FROM members WHERE Email=?` FIRST. `admin@mmrunners.org` is A0444 and is `inactive` (Expiration 2025-02-01). Also: NextAuth v5 sign-in is **POST-only** — a GET to `/api/auth/signin/<provider>` returns `error=Configuration` and means nothing.

## COMMON TASKS
**GitHub Actions:** Check `.github/workflows/` + `git status/diff/log` → identify issues → suggest fixes + commit.
**Photo Manager:** Check `process_photos.py`/`bib_analyzer.py` → data flow (Drive → download → process → output.json → Blob) → optimize.
**Database:** `db/schema_snapshot.sql` = source of truth. **Migrations MUST use `MIGRATION_V*.sql` format.** ⚠️ They do NOT auto-run on push — `run-db-migrations.yml` has its push trigger commented out and is `workflow_dispatch`-only. Merging a PR deploys the code but NOT the SQL. Apply explicitly: `gh workflow run run-db-migrations.yml --ref main -f migration_version=V###` (the run then archives the file to `db/archive/` and pushes a `[skip ci]` commit), or run it locally via `mysql-mmr`. Verify against the DB afterward — never trust the workflow's exit code alone. **`db/schema_snapshot.sql` goes stale the moment a migration lands** — regenerate via `/api/export-schema`. Rename any `MIGRATION_*.sql` files that don't match pattern. Use `mysql-mmr` alias. Schema export via `/api/export-schema` endpoint. **CRITICAL:** Each migration MUST END with self-registration in schema_migrations table: `INSERT INTO schema_migrations (version, description, executed_at) VALUES ('V###', 'description', NOW()) ON DUPLICATE KEY UPDATE executed_at=NOW();` (ensures audit trail + prevents re-runs). **MIGRATION NUMBERING HARD RULE:** Migration files are deleted after deploy, so the filesystem is NOT reliable. Before creating any migration file, query the DB: `mysql-mmr -e "SELECT version FROM schema_migrations ORDER BY executed_at DESC LIMIT 5;"` — this is the only source of truth. New file MUST be `max + 1`. Never rely on CLAUDE.md action-plan numbers or `ls db/MIGRATION_*.sql` — both go stale.
**Web App:** `web-apps/mmr-webapp/` (Next.js) → review TS types, API routes, UI, NextAuth, i18n.

## DATABASE SCHEMA & VALIDATION
**Schema Validation Tools:**
- `validate_schema.py`: Automated validator detects NULL violations, FK orphans, ENUM mismatches, missing PKs, duplicate uniques. Run: `python3 db/validate_schema.py`

**Error Messaging System:** V007 + V008 deployed. `error_context` table, 3 validation triggers, 10 CHECK constraints, `v_unresolved_errors` view, `sp_error_summary_report(days)` procedure.

**Monitoring & Debugging:**
```sql
SELECT * FROM v_unresolved_errors;  -- Unresolved errors (priority-sorted)
CALL sp_error_summary_report(7);    -- Error trends (last 7 days)
SELECT Severity, COUNT(*) FROM error_context WHERE DetectedAt > NOW() - INTERVAL 24 HOUR GROUP BY Severity;
```

## MMR ADMIN UI — ARCHITECTURE
**Tabs:** 1. Payments | 2. Members (Members, Members by District, 🔍 Renewal Audit) | 3. Sync with Google | 4. Admins (Admins, Sync Log, Python Exec, Data Query) | 5. Data Browser | 6. NYRR Todos

**Components** (`mmr-admin/templates/`): `dashboard-panel.html`, `python-code-editor.html`, `python-exec-panel.html`, `table-browser.html`, `match-modal.html`, `admin-panel.html`, `settings-panel.html`, `sync-panel.html`, `processing-log.html` + `styles.css` (static/).

**File pattern:** Components use `initComponent('Name', () => { ... })` via `/static/component-loader.js`. React hooks exported globally — no redeclaration needed. CSS: `<link rel="stylesheet" href="/static/styles.css">`. Components rendered via `window.Component && React.createElement(window.Component, props)`.

## NYRR SYNC — KEY FILES (all bugs resolved 2026-05-25)
- `sync_worker.py` (344 LOC) + `sync_worker_fetch.py` (FinisherFetcher, pace bisection with `pace_min`/`pace_max`) + `sync_worker_backfill.py` (TeamBackfiller) + `sync_worker_reconcile.py` (slug→canonical + `event_url` fix)
- `basecamp/ops/sync_nyrr_reconcile.py` — `reconcile_slug_event_codes()`, also wired as `POST /api/discover/reconcile-slugs` and daily/weekly pipeline steps
- `api_events.py` (398 LOC) — 3-tier matcher; gender normalized M/W/X→Male/Female/Other; Tier 3 requires birth year; `_backfill_member_name_and_year()` helper
- `fuzzy_worker.py` + `api_events_fuzzy.py` — Tier 4 background thread (`POST /api/events/<id>/fuzzy-match`, `GET /status`)
- `api_events_discovery.py` — scans current + prior year via `year=` kwarg

## ACTION PLAN (active — July 2026)
Sequenced backlog. P0=operational (this week), P1=features remaining, P2=code health.
Shipped since May plan (all on main): P1a staleness gate, P1b duplicate detection, P1c match queue + Tier-4 fuzzy, P1e mmr-only backfill (V029 `load_mode`, `run_backfill_mmr_only`), P1f HOF backend (`api_hof.py`), P1g HOF admin tab (`hof-panel.html`). Also: security audit (auth gaps/SQLi/secrets, `test_auth_matrix.py`), Payments Gmail auto-import on load, in-app NYRR scheduler (`nyrr_scheduler.py` replaces deleted `sync-nyrr-weekly.yml` workflow), pytest suite repaired (1348 pass / 0 fail).

**P0 — Operational** (ALL DONE 07-18)
1. ~~Scheduler flag~~ DONE 07-18: `ENABLE_NYRR_SCHEDULER=1` set on `mmr-nyrr-viewer`; logs confirm `[scheduler] started — discovery '0 6 1 * *', finisher '0 2 * * 2'` (discovery: 1st of month 06:00 UTC; finishers: Tue 02:00 UTC).
2. ~~Payments auto-import browser test~~ DONE 07-18: verified live on prod — auto-runs once per load, banner clears.
3. ~~Repo-root `.venv`~~ DONE 07-18: recreated; `mmr` alias works again.
4. ~~Stray root docs~~ RESOLVED 07-18: all three kept as sanctioned standing docs (see Docs discipline).
5. ~~Verify V031~~ DONE 07-18: confirmed via Data Query — V031 applied 2026-05-28; current latest migration is **V032** (nyrr_event_series FK). Next migration = V033.

**P1i — CI test gate — ✅ DONE (shipped across PRs #9–#13 + coverage ratchet)**
- `.github/workflows/ci.yml` runs on push/PR: pytest `mmr-admin/tests` (+ import parity), jest `web-apps/mmr-webapp`, jest `web-apps/gas/membership`, eslint `mmr-admin/static/`. Green.
- SWA deploy (`azure-static-web-apps-orange-tree-…yml`) push-triggered w/ `web-apps/mmr-webapp/**` path filter, gated by jest+typecheck test_job. `db-sql-lint.yml` push/PR on `db/**`. `web-apps/.husky/pre-commit` runs `lint && npm test && build`.
- Coverage ratchet: pytest `--cov-fail-under=48` (baseline ~52%, synced basecamp copies omitted via `mmr-admin/.coveragerc`); jest `coverageThreshold` in `jest.config.ts` (stmts/lines 30, branches 75, funcs 43 — baseline 33/79/47). CI runs `pytest --cov` and `npm test -- --coverage`. GAS: `collectCoverage`+`coverageThreshold` in `web-apps/gas/membership/jest.config.js` (stmts/funcs/lines 35, branches 25; baseline 39/39/39/29) — enforced via the existing `npm test` CI step, no workflow edit. **Raise all floors as coverage improves.**

**P1j — Tests where money & members live (~2-3 days)**
- Webapp API route tests (all 41 `app/api/**/route.ts` handlers untested): `payments/submit`, `donations/submit`, `members/enroll`, `members/register`, auth reset flows — contract tests with mocked mysql2 pool.
- Shared `withApiHandler` wrapper mapping thrown `err.status` → 401/403: ~12 photo/bib routes have no try/catch, so `requireActiveMember()` throws surface as 500s. One wrapper + mechanical adoption + test.
- Flask: dedicated tests for `api_payments_{actions,listings,lookups,debug}` (autoguess criteria matrix, manual-approve orphan patching).
- ESLint over `mmr-admin/static/` (33 JS files, zero lint/test infra) wired into CI; unit tests deferred until P2 splits.

**P1k — Stripe membership payments (~4-5 days) — approved 07-18**
All Stripe code lives in the Next.js webapp (owns `/join`, direct MySQL; Flask has no public-endpoint infra). Flask admin unchanged — Stripe payments surface in existing panels automatically. Key insight: every payments insert is validated against a `gmail_transactions` row (`sp_link_transaction` + `trg_payments_auto_fill`), and `trg_payments_sync_membership_only` handles the full activation cascade — so Stripe writes a ledger row and reuses the proc.
1. Migration (query `schema_migrations` for next number first — hard rule): `stripe_events` idempotency table (`event_id` PK, `payment_intent_id`, `status`, `payload_hash`, `processed_at`) + config keys `IndividualPrice=30`, `FamilyPrice=50`, `FamilyUpgradePrice=20`. Self-registering INSERT at end.
2. Pricing consolidation: `payment_matching.py:~380` + `api_payments_debug.py:~93` hardcode $30/$50 — point both at config table (fallback to literals); webapp reads same keys server-side.
3. `POST /api/payments/stripe/checkout` — Stripe Checkout Session (price from config, `metadata: {memberID, submissionID, plan}`); "Pay by card" option in `/join` step 3 (Zelle/Venmo unchanged). Server recomputes amount.
4. `POST /api/payments/stripe/webhook` — raw-body signature verify; `checkout.session.completed` → idempotency check vs `stripe_events` → verify `amount_total` vs config → insert `gmail_transactions` row (`TransactionNumber`=PaymentIntent id, `PaymentMethod='Stripe'`, `MessageId`=event id) → `CALL sp_link_transaction(...)`. Triggers approve submission + activate member/family.
5. UX: success returns to `/join` done-step polling `/api/members/me` for `status='active'`; cancel returns to payment step with Zelle fallback.
6. Env: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` (Keychain local, Azure SWA settings prod). No publishable key needed — hosted Checkout is a server-side redirect, so `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` is referenced nowhere in the webapp (verified 07-29).
7. Tests: signature rejection, duplicate-event idempotency, amount-mismatch rejection, checkout amount derivation; one testcontainers integration test (synthetic Stripe ledger row + `sp_link_transaction` activates pending member). `stripe listen` for local manual verify.

**P1L — Member portal: NYRR calendar + RSVP, race photos link, My Results (~4-5 sessions) — planned 07-29**
Product decisions (07-29): RSVP roster is **shared** (all members see who's running/volunteering, with a per-member opt-out); calendar is **NYRR events only** (no club_events table this round); gallery URL lives in the **config table** (admin-editable, not an env var).
Ground truth already in place — do NOT rebuild: `members.NYRRRunnerName` + `members.YearBorn` columns exist (exactly the two fields the link form collects); `nyrr_event_runners.mmr_member_id` + `match_method` enum already contains `'manual'` (no enum change → no migration for linking); `nyrr_events` has `event_date`/`is_upcoming`/`distance_km`/`event_url`. Both target pages are placeholders today: `app/(member)/portal/events/page.tsx` (32 LOC "coming soon") and `app/(member)/portal/nyrr/page.tsx` (28 LOC). `portal/nyrr/NyrrClient.tsx` (232 LOC) is **orphaned** — imported nowhere; repurpose it in Phase 4 or delete it, don't leave it. All 13 existing `/api/nyrr/*` routes are `requireAdmin()` — members need new routes, do not loosen the admin ones. Sidebar entries for `/portal/nyrr` and `/portal/photos` exist with `disabled: true` in `components/member/PortalSidebar.tsx:14-15` — flip as each phase lands.

*Session 1 — migration + data reality check.* ✅ DONE 07-29 (migration written, NOT yet applied).
- **`db/MIGRATION_V037.sql`** written: `nyrr_event_rsvps` (`id` PK, `nyrr_event_id` FK→`nyrr_events(id)` CASCADE, `MemberID` FK→`members(MemberID)` CASCADE, `intent` enum('running','volunteering','interested','not_going'), `note` varchar(280), timestamps, **UNIQUE (`nyrr_event_id`,`MemberID`)** so a change is an UPSERT) + `members.ShowRsvpPublicly` tinyint(1) NOT NULL DEFAULT 1 + config `PhotoGalleryUrl`. Every step INFORMATION_SCHEMA-guarded, safe to re-run; the config seed uses **INSERT IGNORE** so a re-run can't stomp an admin-edited URL. All three objects verified absent before writing.
- **⚠️ NOT APPLIED YET** — apply after merge with `gh workflow run run-db-migrations.yml --ref main -f migration_version=V037`, then verify against the DB. Session 2 is blocked on this. Note the workflow's loop iterates **every** `db/MIGRATION_V*.sql` regardless of the `migration_version` input; harmless here (V037 is the only file, and all migrations self-register + are guarded).
- **The DB is MySQL 8.4.8-azure, not 5.7** (this file's header rule is stale but conservative — keep writing guarded single-operation DDL, since `ALTER TABLE … ADD COLUMN IF NOT EXISTS` has never existed in any MySQL).
- **Data reality — the calendar will be legitimately short.** Only **8** future-dated events exist (2026-08-05 → 2026-11-01); Sept and Oct 2026 are **completely empty**, and the sole Nov row is the marathon (discovered back in March). Cause is not a bug: NYRR publishes its calendar only ~8 weeks out — the 07-06 discovery run found nothing past 08-26. Fixed in the same commit by moving `DISCOVERY_CRON` in `mmr-admin/nyrr_scheduler.py` from monthly (`0 6 1 * *`) to **weekly (`0 6 * * 1`)**; an `NYRR_DISCOVERY_CRON` app setting on `mmr-nyrr-viewer` would override the default, so check Azure config if the cadence doesn't change after deploy. Session 2's calendar must therefore **default to ~1 month back → 3 months forward** so it never renders empty, and the empty-state copy should say "NYRR hasn't published races beyond X yet" rather than implying a failure.

*Session 2 — calendar.* ✅ DONE 07-29. V037 verified applied in prod (table + `uq_rsvp_event_member` + both FKs + column + config row all match the migration).
- `GET /api/events/calendar?from=&to=` (`requireActiveMember`) → `lib/db/events.ts` (`getCalendarEvents`, `getLatestKnownEventDate`) + `lib/events-range.ts` (pure civil-date math, default −1/+3 months, `MAX_RANGE_DAYS=400` clamp, 400 on from>to). UI: `portal/events/EventsCalendarClient.tsx` + `_components/{MonthGrid,EventList,eventMeta}` — month grid ≥lg, list below, EN/中文. `{ prefix: '/api/events', tier: 'active' }` added to `lib/access.ts`; sidebar gained a **Race Calendar** entry (it had none for `/portal/events` at all).
- **⚠️ NEW LANDMINE for sessions 3-5 — never `import` a *value* from `lib/db/*` into a client component.** The calendar client pulled range constants from `lib/db/events.ts`, which dragged mysql2 into the browser bundle and failed the build with `Can't resolve 'net'/'tls'`. `import type` is fine (erased at compile time); values are not. Constants now live in `lib/events-range.ts`, which stays server-import-free. `npm run build` catches this — `tsc --noEmit` and jest do NOT.
- Verified beyond the unit tests: the calendar SQL was executed against prod (9 rows in the default window, `DATE_FORMAT` returns clean `YYYY-MM-DD`), and the live dev server confirms `/api/events/calendar` 307s to `/login` for an anonymous caller exactly like `/api/photos`, while public `/api/hof/series` still 200s.
- Two data facts the UI now handles: **every** currently-listed upcoming event has `distance` AND `distance_km` NULL (so the field hides entirely — `distanceLabel()` returns null, never "null"/"0 km"), and an empty window is normal, so the empty state names the latest known race instead of implying failure.
- Note gated API routes 307-redirect to `/login` at the edge rather than returning 401 JSON. A client `fetch` follows that redirect and gets HTML, so `res.ok` can be true while `json()` throws — session 3's RSVP mutations need the same try/catch the calendar client has.
- ⚠️ This worktree had no `node_modules`; `npm ci` in `web-apps/mmr-webapp` is step one of any webapp session here.

*Session 3 — RSVP + roster.* ✅ DONE 07-29.
- `POST /api/events/[id]/rsvp` `{intent, note?}` → `upsertRsvp()` (`INSERT … ON DUPLICATE KEY UPDATE`, values passed **twice** as explicit params — `VALUES()` in the UPDATE clause is deprecated as of MySQL 8.0.20 and the row-alias form needs 8.0.19+). `DELETE` clears it and is idempotent (clearing a missing RSVP is a 200, not a 404 — the caller's end state is already true). Member always comes from the session; a `memberId` in the body is ignored. Status codes: 400 bad id/intent/note>280/bad JSON, 404 unknown event (checked *before* the write so the FK can't surface as a 500), **409 for a race that already happened** (race day itself is still open, compared in NY time).
- `GET /api/events/[id]/roster` → names grouped by intent. **The `ShowRsvpPublicly` filter lives in `getEventRoster()`, not the route**, so no future caller can leak a name by forgetting to filter; opted-out members are counted via `hiddenCount` but their name *and note* never enter the payload. `not_going` is counted, never listed. A member with no name falls back to their MemberID, never their email.
- Profile opt-out toggle wired through `Member.showRsvpPublicly` → `rowToMember` (absent/NULL ⇒ **true**, matching the DB default — failing closed would silently unlist everyone) → `updateMemberProfile` (writes 1/0, never a JS boolean) → `PATCH /api/members/me` (`z.boolean()`, so `"false"`/`0` are rejected rather than coerced).
- UI: `_components/{RsvpControls,RosterPanel,EventCard}`; tapping the selected intent again clears it. **Month nav moved out of `MonthGrid` into the container** — the grid is `hidden` below `lg`, so nav nested inside it was unreachable on mobile; the card list now also renders in month view, since RSVP lives in the cards and a desktop member looking only at the grid could not respond.
- Live-verified against prod with cleanup: 3 upserts on one key → 1 row, intent updated, `updated_at` advanced past `created_at`, table returned to 0 rows.
- Admin-side volunteer-coverage view remains out of scope (queryable via the Data Browser).

*Session 4 — race photos link.* ✅ DONE 07-29. `lib/db/gallery.ts` (`getPhotoGalleryUrl()` → config `PhotoGalleryUrl`, default `https://mmr-data-pipeline.web.app/`) + **`lib/safe-url.ts`** (`isSafeHttpUrl`/`safeHttpUrlOr` — http(s) only; rejects `javascript:`/`data:`/protocol-relative, and rejects embedded whitespace/control chars because browsers strip those before dispatch, so `java\nscript:` is live in an href but passes a naive `startsWith` check). Unsafe or malformed config degrades to the shipped default; if that's unusable too the caller gets null and hides the link. Rendered as an `<a target="_blank" rel="noopener noreferrer">` in the sidebar + a dashboard card (also added a Race Calendar dashboard card); both read the URL server-side in the layout/page and pass it down, wrapped in try/catch so a DB hiccup hides the link instead of breaking the portal shell. `/portal/photos` (internal photo/bib service) untouched. **Reuse `safeHttpUrlOr` for any future config-sourced href.**

*Session 5 — My Results.* ✅ DONE 07-29. `lib/db/nyrr-results.ts` + `GET /api/members/me/nyrr-results` (scoped to the session member, no id param), `POST /api/members/me/nyrr-link` (saves `NYRRRunnerName`+`YearBorn`, returns **candidates only**), `POST /api/members/me/nyrr-link/confirm`. Access rule `/api/members/me/nyrr` → `active` sits **above** the looser `/api/members/me` → `member` rule. UI: `NyrrResultsClient` branches on linked-vs-not; **the orphaned `NyrrClient.tsx` is now reused** (working recharts dashboard, adapter maps `MemberResult`→`NyrrResult`) and `NyrrLinkForm` handles collect→confirm. Sidebar `/portal/nyrr` un-disabled.
- **Security boundary:** `runnerIds` at confirm is untrusted — `confirmRunnerLinks()` intersects it with a freshly computed candidate set (so a forged id issues **no UPDATE at all**) and the UPDATE re-asserts `mmr_member_id IS NULL OR = ?`. Criteria are re-read from the DB, never taken from the confirm body, so a caller can't widen their own match. Writes `match_method='manual'`, `matched_by='member:<MemberID>'`, and refreshes `nyrr_events.mmr_matched_count` so admin dashboards don't drift.
- **⚠️ PERF LANDMINE — never wrap an indexed name column in `LOWER()`/`TRIM()` here.** `nyrr_event_runners` has ~1.65M unmatched rows and the columns are `utf8mb4_unicode_ci`, i.e. **already case-insensitive**. Measured on prod: `runner_name = ?` uses `idx_runner_name` and examines **6** rows (~0.9s incl. Sweden round-trip); `LOWER(TRIM(runner_name)) = LOWER(?)` degrades to `type=index`, **1,634,888 rows, ~8s**. Trim the *input* in JS instead. Verified end-to-end against prod: a real runner name + birth year derived from recorded age returned 3 correct candidates, and shifting the birth year by 25 correctly returned 0.
- Age check uses **`ne.event_year`**, not `YEAR(CURDATE())`. No last-name-only tier (the admin path stopped auto-committing that after wrong matches, and a pre-filtered list a member trusts is worse). `ner.gender = ''` is a real value distinct from NULL and is treated as unknown.
- **Data reality:** 360 members are already linked across 3,731 runner rows, but **50 members have `NYRRRunnerName` and none of those also have `YearBorn`** — the link form is genuinely needed. ⚠️ **8 of 360 linked members have physically impossible age spreads** (e.g. A0022: ages 8–65 across 2018–2026), i.e. pre-existing wrong matches from `auto_lastname` (213 rows) and/or the admin Tier-2 `YEAR(CURDATE())` bug. Members will now SEE those bad rows on this page. Not fixed here (out of scope, and re-matching 3.7k rows needs its own pass) — see P1m below.

**P1n — Membership expiration + renewal mail (07-30) — code SHIPPED, migration PENDING**
See the MEMBERSHIP EXPIRATION & RENEWAL MAIL section above for the design and every landmine. Remaining steps, in order:
1. **Apply V038**: `gh workflow run run-db-migrations.yml --ref main -f migration_version=V038`, then verify against the DB (`fn_next_expiration` exists, `notification_log` + `uq_notification_dedupe`, both config keys, and that `sp_reconcile_member_payments`/`trg_payments_sync_membership_only` were replaced). Nothing renews on the new rule until this lands — the old trigger keeps writing `MembershipYearEnd`.
2. **Set `JOB_SECRET`** in GitHub Actions secrets and SWA app settings (same value).
3. **Dry run** the workflow (`dryRun: true`) and read the stage breakdown before letting a real send go out. Expect a large T60 count — all 408 actives share 2027-03-31.
4. ~~Admin "Mark Active" rolling rule~~ WON'T DO (decided 11-30): `api_members_status.py` deliberately sets `config.MembershipYearEnd` (the next March 31) — an admin activation snaps to the club year, it does not grant a year from the click date.
5. Early renewal for ACTIVE members (11-30): portal dashboard always shows `RenewEarlyCard` (`app/(member)/portal/_components/`) → `/join`. Before this, the navbar hid `/join` for active members and the dashboard only linked it within 30 days of expiry.

**P1m — NYRR match hygiene — ✅ DONE 07-30 (first pass; a review backlog remains)**
1. **Tier-2 year fix, shipped.** `api_events_match.py` compared `YEAR(CURDATE()) - YearBorn` against `er.age`, but `age` is age **at race time**. The UPDATE is scoped to one event, so `event_year` is a constant — it's now fetched as `COALESCE(event_year, YEAR(event_date))` and passed as a parameter (no extra join). A NULL year makes the age branch false, so a member with a birth year is left for the human queue rather than guessed at. `er.age IS NULL` behaves the same, deliberately. Tests: `mmr-admin/tests/test_events_match_age_year.py` (10) — note they strip `--` comments before asserting, because the comments quote the old buggy expression.
   - ⚠️ **The bug was latent, not the cause of the bad links.** Only **33 members have `YearBorn` and none of them are linked**, so the age branch has effectively never fired; nearly every member reaches Tier 2 via the "no birth year → skip validation" path. Fixing it matters going forward (as `YearBorn` gets populated by the P1L link form) but it explains none of the existing damage.
2. **Audit tool, shipped:** `mmr-admin/audit_nyrr_links.py` — read-only by default, `--unlink` opt-in, `--member/--method/--min-deviation/--min-modal-agreement` filters. Tests: `tests/test_audit_nyrr_links.py` (11).
   - **No stored birth year to check against**, so the reference is each member's **modal implied birth year** (`event_year - age`). Members with <2 rows are never flagged. `--min-modal-agreement` excludes members whose modal cluster is too weak to trust (A0034: 17/54 rows agreed — selectively unlinking "the others" there could delete the *correct* rows).
   - **Real scale was far worse than the 8 members first reported: 311 inconsistent rows across 73 of 360 members.** Failure rate by tier: `auto_lastname` **29%** (60/209), `auto_name` 9%, `auto_firstlast` 7%, even `manual` 7%. 274 of 311 deviated by >5 years, i.e. genuinely different people rather than NYRR's birthday rounding.
   - **Applied policy B on 07-30: 80 rows unlinked** (>5yr deviation AND ≥60% modal agreement) → `mmr_member_id=NULL`, `match_method='unmatched'`, `matched_by/matched_at` cleared. Nothing deleted; **exact revert in `db/archive/REVERT_nyrr_link_audit_20260730.sql`** (generated from live values immediately before the write). Verified: 3731→3651 linked rows, all 80 rows still present and queued, no member lost every link, policy-B re-audit clean, A0077 went from ages 36–65 to a consistent 36–42 across 2020–2026.
   - Also repaired **8 pre-existing stale `nyrr_events.mmr_matched_count`** values (all undercounts, none caused by this unlink — derived data, so no revert needed).
3. **Remaining backlog (not done):** **231 inconsistent rows across 47 members** still linked, including **40 members whose modal cluster is under 60%** — those need a human to review the whole set rather than an automated rule. Run `python3 mmr-admin/audit_nyrr_links.py` for the current list. ⚠️ **Do NOT use `NYRRRunnerName` disagreeing with `FirstName/LastName` as a bad-match signal** — 18 members have a legitimate mismatch, because Chinese members commonly hold an English given name in the club record and their pinyin/legal name at NYRR ('David (Yi) Wan' vs 'Yi Wan', 'Rui (Rae) Qi' vs 'Rae Qi'). Age consistency is the reliable signal.

*Cross-cutting.* Tests per P1j: jest route contract tests with a mocked mysql2 pool — RSVP upsert idempotency, roster respects opt-out, **results are scoped to the session member (member A must not read member B)**, link-form validation (year range, name length), gallery URL scheme rejection, calendar range clamping. Run `mmr-check` + `npm run build`; coverage floors in `jest.config.ts` must not regress. ⚠️ **Local dev has no local DB — `mmr-web` writes to the production database**, so RSVP/link testing creates real rows; use a disposable test member and clean up.

**P1h — Hall of Fame public page — ✅ SHIPPED (07-20)**
- Page `app/(public)/hall-of-fame/page.tsx` (App Router, no auth); navbar link (`nav.hof`, EN/中文); same-origin Next.js routes `app/api/hof/series/route.ts` + `app/api/hof/series/[slug]/route.ts` (direct MySQL, mirror Flask `api_hof.py`).
- Product call (0fc2e8f): shows record holder per category only (top-1), API still returns full 3-person podium if 2nd/3rd wanted back.
- 07-20 fix (4796b47): detail route now selects `events_completed` (was undefined in "Across N race editions").

**P1d — NYRR phases 3-5 (optional) — NOT shipped**
Member backfill report (members never matched), race-history in member tooltip, annual MMR finishes summary. Defer until match-queue usage shows signal.

**P2 — Code health (background)**
All prior mmr-admin offenders split (07-20): every `mmr-admin/*.py` now ≤389 and every `static/*.js` now ≤300 — mmr-admin is CLEAN vs hard-rule (py 400, JS 300). Remaining offenders are all in the Next.js webapp (TS/React limit 300):
| File | LOC | Limit | Status |
|---|---|---|---|
| `app/(public)/join/page.tsx` | ~~870~~ 117 | 300 | ✅ split 07-20 → `join/_components/` (useJoinFlow + step components) |
| `app/(public)/donate/page.tsx` | ~~532~~ 97 | 300 | ✅ split 07-20 → `donate/_components/` (useDonateFlow + step components) |
| `lib/email/templates.ts` | ~~505~~ 28 | 300 | ✅ split 07-21 → `_layout.ts` (wrap+constants) + `templates/{membership,payments,auth}.ts`; `templates.ts` now a barrel (zero caller churn) |
| `app/(public)/faq/page.tsx` | 471 | 300 | open |
| `lib/db/photos.ts` | 456 | 300 | open |
| `components/photos/PhotoDetailOverlay.tsx` | 353 | 300 | open |
| `app/(member)/portal/photos/references/page.tsx` | 318 | 300 | open |
| `app/login/page.tsx` | ~~370~~ 94 | 300 | ✅ split 07-30 → `login/_components/` (useLoginFlow + SocialSignIn/CredentialsForm/GoodbyeBanner + `messages.ts` error copy, largest file 120) |
| `lib/email/templates/payments.ts` | 317 | 300 | open (grew past the limit after the 07-21 templates split) |
(rerun `find web-apps/mmr-webapp \( -name '*.ts' -o -name '*.tsx' \) -not -path '*/node_modules/*' -not -path '*/.next/*' -exec wc -l {} + | sort -rn` before picking; excludes `__tests__`.)

**P3 — Open questions**
NYRR backfill depth (recommend 2024+). Add `validate_schema.py` to CI? Include NYRR registrants in match queue? Member-merge tool (deferred — FK risk; revisit if dupes accumulate).

## QUICK REFS
**Key files:** `db/schema_snapshot.sql`, `load-env.sh`, `mmr-admin/api_*.py`, `mmr-admin/test_imports.py`.
**Azure:** `mmr-mysql-v4` (Sweden Central), use `mysql-mmr` alias. App Service `mmr-nyrr-viewer`, resource group `mmr-resources` (see `adm-logs`/`adm-status` aliases).

**Shell shortcuts (defined in `~/.zshrc`):**
| Command | What it does |
|---|---|
| `mmr` | `cd ~/github/mmr/trailhead` + activate `.venv` + `source load-env.sh` — **always run first** |
| `mysql-mmr` | `mysql --login-path=mmr -D mmrdb` — direct DB shell |
| `mmr-web` | Start Next.js webapp dev server (`web-apps/mmr-webapp/start-dev.sh`) |
| `mmr-check` | TypeScript typecheck (`npx tsc --noEmit`), no full build |
| `mmr-log` | `git log --oneline -15` |
| `nyrr` | Start Flask admin **locally** (`mmr-admin/app.py`) at http://localhost:5050 |
| `adm-test` | Run `mmr-admin/test_imports.py` (import parity check) |
| `adm-logs` | Stream **Azure** webapp logs live |
| `adm-restart` | Restart **Azure** webapp (not local) |
| `adm-status` | Check Azure webapp state |
| `adm-debug <code>` | Debug single NYRR event locally (e.g. `adm-debug 26WASH`) |
| `runner-summary <code>` | MySQL summary for one event's runners (e.g. `runner-summary 26WASH`) |

**Data Query Quick Reference:**

Count MMR vs. other teams for an event:
```sql
SELECT 
  COUNT(*) AS total_loaded, 
  SUM(team_code = 'MMR') AS mmr_runners, 
  SUM(team_code IS NULL OR team_code != 'MMR') AS other_teams 
FROM nyrr_event_runners ner 
JOIN nyrr_events ne ON ne.id = ner.nyrr_event_id 
WHERE ne.event_code = 'B2026';
```

## LOCAL DEV — NYRR RUNNER DATA
**Quick DB state check** (run after `mmr`):
```bash
python3 - <<'EOF'
import sys; sys.path.insert(0, 'mmr-admin')
from db import query
for r in query("SELECT processing_status, COUNT(*) as n FROM nyrr_events GROUP BY processing_status"): print(f"  {r['processing_status']}: {r['n']}")
print(f"Total runners: {query('SELECT COUNT(*) as n FROM nyrr_event_runners')[0]['n']}")
print(f"Matched:       {query('SELECT COUNT(*) as n FROM nyrr_event_runners WHERE mmr_member_id IS NOT NULL')[0]['n']}")
EOF
```

**Populate runner data locally (CLI — no deploy needed):**
```bash
mmr   # loads venv + env

# Test run: process 10 pending events
python3 basecamp/ops/sync_nyrr_events.py --mode daily --batch-size 10

# Full backlog: process all pending (same as weekly GitHub Action)
python3 basecamp/ops/sync_nyrr_events.py --mode weekly

# Reprocess one event by code
python3 basecamp/ops/sync_nyrr_events.py --mode single --event-code 26WASH
```

**Via admin UI locally:**
```bash
mmr && nyrr   # start Flask admin at http://localhost:5050
# → NYRR Todos tab → filter by "Pending" → click ▶ Load per event
# → "Discover New Events" to pull current year from NYRR API first
```

**GitHub Actions (remote, no local setup):**
Go to repo → Actions → "NYRR Weekly Sync & Finisher Audit (Tuesday)" → Run workflow (supports `workflow_dispatch`).

## SELF-CHECKING (before marking any task done)
Run this mental checklist — catches the class of bugs that appeared in the polling saga:

**Cross-boundary vocabulary:** When a string crosses any boundary (backend→frontend, Python→JS, DB→API), write a contract test that reads both sides. Key pairs to check: `status='done'` vs `=== 'done'`, camelCase vs snake_case field names, `operation` field present in every dict that reaches the frontend.

**Every async loop must have:**
- `!r.ok` / non-200 handler → `clearInterval` / stop
- `try/catch` around the fetch → stop on network error
- Max-retry cap (e.g. `maxPolls`) → stop if job hangs
- Cleanup return value or ref → cancel on unmount

**Every dict that crosses Python→JS:** Verify every field the frontend reads is explicitly mapped in the Python dict. Missing fields (`operation`, `completedAt`) silently become `undefined` and break filter/sort logic with no error.

**Polling pattern — use `window.pollUntilDone`** (defined in `index.html`). Never write a raw `setInterval` for job status polling. `pollUntilDone` handles all stop conditions and returns a cleanup function.

**Test file for this pattern:** `mmr-admin/tests/test_sync_jobs_contract.py` — add a test whenever a new status string, field name, or polling consumer is added.

## GIT DISCIPLINE
**Main only** (no long-lived branches). Semantic commits (feat:, fix:, chore:, docs:). **Before commit:** `git status`, `git diff`, `git log -1`. **Avoid:** force push, rewrite history, secrets, large binaries. **Ask first:** destructive ops. **Important:** Commit code + `_context.md` together in one commit (avoids race conditions).

## TOKEN DISCIPLINE
**Model routing:** Simple tasks (rename, typo, grep) → Haiku. Complex (refactor, schema, multi-service) → Opus. Suggest disabling extended thinking for non-chain-of-thought tasks.
**Response caps:** Simple ≤10 lines. Code change ≤30 lines. Architecture ≤60 lines (ask before more). Never >80 lines without user asking.
**Tool discipline:** Max 1 file read per cycle (state WHY/WHAT first). Don't re-read unless edited. Chain shell commands: `cd && cat && grep` = 1 call.
**Output discipline:** No preamble/recap/unsolicited suggestions. Show ONLY changed lines. The edit tool shows your changes.
**Docs discipline:** Sanctioned standing docs (maintained, tracked): `MONOREPO.md` (human onboarding/architecture), `NYRR_OPS.md` (NYRR data policy), `PUBLIC_SITE_PLAN.md` (active public-site/Stripe plan, partially shipped), `WeChat_Member_Matching_Agent_Prompt.md` (runbook for root `wechat_member_matcher.py`). HARD RULE — Do NOT create any OTHER standalone .md files. All documentation goes into CLAUDE.md (permanent notes) or _context.md (session notes). One-off analyses → inline (no .md). Never create: REFACTOR_SUMMARY.md, INTEGRATION_GUIDE.md, ROUTES_REFERENCE.md, etc. Consolidate instead. Examples: ❌ Create 3 .md docs ✅ Add 1-2 sections to CLAUDE.md + entry in _context.md.
**Context updates:** 3 lines max (`### MM-DD HH:MM UTC — title` + `Changed: X. Status: Y. Next: Z.`). Insert at top. No re-reads; use str_replace. Trim to 3 sessions; move excess to `_context_archive.md`.
**Efficiency:** Don't read files you don't need. Batch edits. Use grep/glob, not bash find. Cache knowledge. Never cat large files; use `head`/`sed`/`grep`. Error message first before source code. Diff-first edits. Chain shell commands. Always `python3`/`pip3`.

**Last updated:** July 18, 2026
