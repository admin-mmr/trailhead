### 12-08 00:30 UTC — Stripe → bank: payouts itemised on /admin/stripe
Changed: "Payouts to the bank" card + `format=payouts-csv`: each payout (by arrival date) itemised via `balanceTransactions.list({payout})` and matched to bookings, with a gap check; `matchTxn`/`makeContext` extracted; `lib/stripe-reconcile-payouts.ts`; /admin/gala links to /admin/stripe.
Status: jest 1433 + tsc + lint + build green; 3 test-account payouts itemised, gap 0; not browser-checked, live key not exercised. Next: check a real bank deposit on the PR preview.

### 12-07 23:30 UTC — Stripe reconciliation page (fees per membership/gala payment)
Changed: `/admin/stripe` + `GET /api/admin/stripe/reconcile?from&to[&format=csv]` list Stripe balance transactions and match each to its `payments` rows by PaymentIntent (gross/fee/net, fee split pro rata for gala ticket+donation), flag unbooked/mismatch/unknown refunds + DB card bookings missing in Stripe; `lib/stripe-reconcile{,-shared,-csv}.ts`; no migration.
Status: jest 1426 + tsc + lint + build green; real run vs Stripe TEST + prod DB (read-only) matched correctly; page not browser-checked, live key not exercised; nothing committed. Next: open /admin/stripe in prod for Nov–Dec live fees.

### 12-07 21:35 UTC — District page lists the members behind the count
Changed: `mmr-admin/api_district_count.py` `/district/<name>?status=active|inactive` now renders a roster table (ID, name, type, expiration, email, phone, WeChat) under the number; second query only runs when the count > 0; 5 new tests.
Status: 168 district tests green; Brooklyn inactive rendered vs prod (read-only, 3 rows = count). Next: merge near-duplicate District spellings (NJ, Nassau, Great Neck Long Island…).
