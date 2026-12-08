### 12-08 04:15 UTC — District page: district dropdown (follow-up to PR #73)
Changed: `mmr-admin/api_district_count.py` adds a district dropdown (counts per status, biggest first) + `GET /district[?name=]` picker/redirect; lookup case-insensitive via one all-districts query. PR #73 (roster table) merged + deployed 12-08 02:53 WITHOUT this commit.
Status: full mmr-admin pytest 1664 green; views rendered vs prod (read-only). Next: merge near-duplicate District spellings; unknown admin URLs return 500 instead of 404 (pre-existing).

### 12-07 23:30 UTC — Stripe reconciliation page (fees per membership/gala payment)
Changed: `/admin/stripe` + `GET /api/admin/stripe/reconcile?from&to[&format=csv]` list Stripe balance transactions and match each to its `payments` rows by PaymentIntent (gross/fee/net, fee split pro rata for gala ticket+donation), flag unbooked/mismatch/unknown refunds + DB card bookings missing in Stripe; `lib/stripe-reconcile{,-shared,-csv}.ts`; no migration.
Status: jest 1426 + tsc + lint + build green; real run vs Stripe TEST + prod DB (read-only) matched correctly; page not browser-checked, live key not exercised; nothing committed. Next: open /admin/stripe in prod for Nov–Dec live fees.

### 12-07 UTC — /admin/payouts: Stripe deposit breakdown for bank reconciliation
Changed: `/admin/payouts` lists Stripe payouts (= bank deposits) and, per payout, every payment/refund/fee matched to member + purpose (`lib/payouts/{breakdown,stripe}.ts`, `lib/db/payout-matches.ts`); CSV at `/api/admin/payouts/[id]/export`. Complements main's `/admin/stripe` (date-range fee audit; payouts only summarised there).
Status: PR #77, merged with main; jest + tsc + build green; Stripe calls probed in test mode, SQL run read-only on prod (all 6 live Stripe payments match); page not browser-checked (needs admin sign-in). Next: consider cross-linking or merging the two Stripe admin pages.
