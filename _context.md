### 12-08 04:15 UTC — District page: district dropdown (follow-up to PR #73)
Changed: `mmr-admin/api_district_count.py` adds a district dropdown (counts per status, biggest first) + `GET /district[?name=]` picker/redirect; lookup case-insensitive via one all-districts query. PR #73 (roster table) merged + deployed 12-08 02:53 WITHOUT this commit.
Status: full mmr-admin pytest 1664 green; views rendered vs prod (read-only). Next: merge near-duplicate District spellings; unknown admin URLs return 500 instead of 404 (pre-existing).

### 12-08 00:30 UTC — Stripe → bank: payouts itemised on /admin/stripe
Changed: "Payouts to the bank" card + `format=payouts-csv`: each payout (by arrival date) itemised via `balanceTransactions.list({payout})` and matched to bookings, with a gap check; `matchTxn`/`makeContext` extracted; `lib/stripe-reconcile-payouts.ts`; /admin/gala links to /admin/stripe.
Status: jest 1433 + tsc + lint + build green; 3 test-account payouts itemised, gap 0; not browser-checked, live key not exercised. Next: check a real bank deposit on the PR preview.

### 12-07 23:30 UTC — Stripe reconciliation page (fees per membership/gala payment)
Changed: `/admin/stripe` + `GET /api/admin/stripe/reconcile?from&to[&format=csv]` list Stripe balance transactions and match each to its `payments` rows by PaymentIntent (gross/fee/net, fee split pro rata for gala ticket+donation), flag unbooked/mismatch/unknown refunds + DB card bookings missing in Stripe; `lib/stripe-reconcile{,-shared,-csv}.ts`; no migration.
Status: jest 1426 + tsc + lint + build green; real run vs Stripe TEST + prod DB (read-only) matched correctly; page not browser-checked, live key not exercised; nothing committed. Next: open /admin/stripe in prod for Nov–Dec live fees.
