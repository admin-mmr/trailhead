### 12-08 04:23 UTC — /admin/payouts: Stripe deposit breakdown for bank reconciliation
Changed: `/admin/payouts` lists Stripe payouts (= bank deposits) and, per payout, every payment/refund/fee matched to member + purpose (`lib/payouts/{breakdown,stripe}.ts`, `lib/db/payout-matches.ts`); CSV at `/api/admin/payouts/[id]/export`. Complements main's `/admin/stripe` (date-range fee audit; payouts only summarised there).
Status: PR #77, merged with main; jest + tsc + build green; Stripe calls probed in test mode, SQL run read-only on prod (all 6 live Stripe payments match); page not browser-checked (needs admin sign-in). Next: consider cross-linking or merging the two Stripe admin pages.

### 12-08 04:15 UTC — District page: district dropdown (follow-up to PR #73)
Changed: `mmr-admin/api_district_count.py` adds a district dropdown (counts per status, biggest first) + `GET /district[?name=]` picker/redirect; lookup case-insensitive via one all-districts query. PR #73 (roster table) merged + deployed 12-08 02:53 WITHOUT this commit.
Status: full mmr-admin pytest 1664 green; views rendered vs prod (read-only). Next: merge near-duplicate District spellings; unknown admin URLs return 500 instead of 404 (pre-existing).

### 12-08 00:30 UTC — Stripe → bank: payouts itemised on /admin/stripe
Changed: "Payouts to the bank" card + `format=payouts-csv`: each payout (by arrival date) itemised via `balanceTransactions.list({payout})` and matched to bookings, with a gap check; `matchTxn`/`makeContext` extracted; `lib/stripe-reconcile-payouts.ts`; /admin/gala links to /admin/stripe.
Status: jest 1433 + tsc + lint + build green; 3 test-account payouts itemised, gap 0; not browser-checked, live key not exercised. Next: check a real bank deposit on the PR preview.
