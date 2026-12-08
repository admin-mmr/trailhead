### 12-08 04:45 UTC — mmr-admin: unknown URLs return 404, not 500
Changed: `helpers.register_error_handlers` catch-all now passes Flask `HTTPException`s through with their own code (404/405/abort(4xx)) as JSON; real crashes stay 500 and are now logged with the path; `tests/test_error_handlers.py` (5).
Status: full mmr-admin pytest 1669 green; `test_imports.py` fails identically on main (shared modules not synced locally). Next: after deploy, `curl admin.mmrunners.org/no-such-page-xyz` → 404.

### 12-08 04:23 UTC — /admin/payouts: Stripe deposit breakdown for bank reconciliation
Changed: `/admin/payouts` lists Stripe payouts (= bank deposits) and, per payout, every payment/refund/fee matched to member + purpose (`lib/payouts/{breakdown,stripe}.ts`, `lib/db/payout-matches.ts`); CSV at `/api/admin/payouts/[id]/export`. Complements main's `/admin/stripe` (date-range fee audit; payouts only summarised there).
Status: PR #77, merged with main; jest + tsc + build green; Stripe calls probed in test mode, SQL run read-only on prod (all 6 live Stripe payments match); page not browser-checked (needs admin sign-in). Next: consider cross-linking or merging the two Stripe admin pages.

### 12-08 04:15 UTC — District page: district dropdown (follow-up to PR #73)
Changed: `mmr-admin/api_district_count.py` adds a district dropdown (counts per status, biggest first) + `GET /district[?name=]` picker/redirect; lookup case-insensitive via one all-districts query. PR #73 (roster table) merged + deployed 12-08 02:53 WITHOUT this commit.
Status: full mmr-admin pytest 1664 green; views rendered vs prod (read-only). Next: merge near-duplicate District spellings; unknown admin URLs return 500 instead of 404 (pre-existing).
