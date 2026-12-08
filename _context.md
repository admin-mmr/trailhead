### 12-08 15:10 UTC — Districts cleaned up + fixed list in join/profile
Changed: PROD DATA — 10 members re-districted (NYC/Bronx→Manhattan, NJ→New Jersey (excl. JC), Nassau/Suffolk County/Mineola…→Long Island, Great Neck Long Island→Great Neck); revert `db/archive/REVERT_district_cleanup_20261208.sql`. `lib/districts.ts` (11 values) + `components/member/DistrictSelect.tsx` replace free text in `/join` + profile; enroll, payments/submit, members/me validate via `districtSchema`.
Status: jest 1437 + tsc + lint + build green; join dropdown browser-checked (no submit). Next: decide whether 'New Jersey' and 'New Jersey (excl. JC)' should merge.

### 12-08 04:45 UTC — mmr-admin: unknown URLs return 404, not 500
Changed: `helpers.register_error_handlers` catch-all now passes Flask `HTTPException`s through with their own code (404/405/abort(4xx)) as JSON; real crashes stay 500 and are now logged with the path; `tests/test_error_handlers.py` (5).
Status: full mmr-admin pytest 1669 green; `test_imports.py` fails identically on main (shared modules not synced locally). Next: after deploy, `curl admin.mmrunners.org/no-such-page-xyz` → 404.

### 12-08 04:23 UTC — /admin/payouts: Stripe deposit breakdown for bank reconciliation
Changed: `/admin/payouts` lists Stripe payouts (= bank deposits) and, per payout, every payment/refund/fee matched to member + purpose (`lib/payouts/{breakdown,stripe}.ts`, `lib/db/payout-matches.ts`); CSV at `/api/admin/payouts/[id]/export`. Complements main's `/admin/stripe` (date-range fee audit; payouts only summarised there).
Status: PR #77, merged with main; jest + tsc + build green; Stripe calls probed in test mode, SQL run read-only on prod (all 6 live Stripe payments match); page not browser-checked (needs admin sign-in). Next: consider cross-linking or merging the two Stripe admin pages.
