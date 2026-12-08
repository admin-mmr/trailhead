### 12-08 04:45 UTC — mmr-admin: unknown URLs return 404, not 500
Changed: `helpers.register_error_handlers` catch-all now passes Flask `HTTPException`s through with their own code (404/405/abort(4xx)) as JSON; real crashes stay 500 and are now logged with the path; `tests/test_error_handlers.py` (5).
Status: full mmr-admin pytest 1669 green; `test_imports.py` fails identically on main (shared modules not synced locally). Next: after deploy, `curl admin.mmrunners.org/no-such-page-xyz` → 404.

### 12-08 04:15 UTC — District page: district dropdown (follow-up to PR #73)
Changed: `mmr-admin/api_district_count.py` adds a district dropdown (counts per status, biggest first) + `GET /district[?name=]` picker/redirect; lookup case-insensitive via one all-districts query. PR #73 (roster table) merged + deployed 12-08 02:53 WITHOUT this commit.
Status: full mmr-admin pytest 1664 green; views rendered vs prod (read-only). Next: merge near-duplicate District spellings; unknown admin URLs return 500 instead of 404 (pre-existing).

### 12-07 23:30 UTC — Stripe reconciliation page (fees per membership/gala payment)
Changed: `/admin/stripe` + `GET /api/admin/stripe/reconcile?from&to[&format=csv]` list Stripe balance transactions and match each to its `payments` rows by PaymentIntent (gross/fee/net, fee split pro rata for gala ticket+donation), flag unbooked/mismatch/unknown refunds + DB card bookings missing in Stripe; `lib/stripe-reconcile{,-shared,-csv}.ts`; no migration.
Status: jest 1426 + tsc + lint + build green; real run vs Stripe TEST + prod DB (read-only) matched correctly; page not browser-checked, live key not exercised; nothing committed. Next: open /admin/stripe in prod for Nov–Dec live fees.
