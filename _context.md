### 12-07 23:30 UTC — Stripe reconciliation page (fees per membership/gala payment)
Changed: `/admin/stripe` + `GET /api/admin/stripe/reconcile?from&to[&format=csv]` list Stripe balance transactions and match each to its `payments` rows by PaymentIntent (gross/fee/net, fee split pro rata for gala ticket+donation), flag unbooked/mismatch/unknown refunds + DB card bookings missing in Stripe; `lib/stripe-reconcile{,-shared,-csv}.ts`; no migration.
Status: jest 1426 + tsc + lint + build green; real run vs Stripe TEST + prod DB (read-only) matched correctly; page not browser-checked, live key not exercised; nothing committed. Next: open /admin/stripe in prod for Nov–Dec live fees.

### 12-07 21:35 UTC — District page lists the members behind the count
Changed: `mmr-admin/api_district_count.py` `/district/<name>?status=active|inactive` now renders a roster table (ID, name, type, expiration, email, phone, WeChat) under the number; second query only runs when the count > 0; 5 new tests.
Status: 168 district tests green; Brooklyn inactive rendered vs prod (read-only, 3 rows = count). Next: merge near-duplicate District spellings (NJ, Nassau, Great Neck Long Island…).

### 12-06 UTC — Find my member ID page, gala lookup link + guest autocomplete, event status in portal
Changed: public `/member-lookup` (masked results, "Email me" sends full ID to the address on file, `member_id_lookup` email, 10-min cooldown); gala form "Look it up" link + signed-in guest member picker; `searchMembers` multi-word + district; `/portal/registrations` lists open events not yet registered; dashboard cards show registered/guest/waitlist/unpaid.
Status: jest 1404 + tsc + lint + build green; lookup page + gala link browser-checked vs prod (read-only, no email sent); signed-in picker/portal not browser-checked; nothing committed. Next: send one real "Email me" to an admin record to see the mail.
