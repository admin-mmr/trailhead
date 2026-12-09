### 12-08 21:30 UTC — Gala: skip already-paid in reminders; cancel unpaid registrations (user + admin)
Changed: `paidElsewhereSql()` (new `lib/db/gala/paid-elsewhere.ts`) used by `ordersToRemind`, `getGalaStats` (`pending.paidElsewhere`) and `listGalaOrders` (`paidElsewhere`, shown in OrdersTable/StatsTiles). Trigger: A0388 had an abandoned checkout GALA-2RZV6C3T + paid GALA-NW3BSC6G (one $60 charge, no money issue).
Also: registrant "Cancel this registration (not paid)" button (confirm) and admin per-order cancel → `expired` via `cancelPendingOrder()` + `POST /api/admin/gala/[slug]/cancel-order`.
Status: paid-elsewhere SQL run read-only on prod; jest 1453 + tsc + lint + build green; branch `claude/gala-reminders-skip-paid`, uncommitted; not browser-checked. Next: commit + PR on request.

### 12-08 15:10 UTC — Districts cleaned up + fixed list in join/profile
Changed: PROD DATA — 10 members re-districted (NYC/Bronx→Manhattan, NJ→New Jersey (excl. JC), Nassau/Suffolk County/Mineola…→Long Island, Great Neck Long Island→Great Neck); revert `db/archive/REVERT_district_cleanup_20261208.sql`. `lib/districts.ts` (11 values) + `components/member/DistrictSelect.tsx` replace free text in `/join` + profile; enroll, payments/submit, members/me validate via `districtSchema`.
Status: jest 1437 + tsc + lint + build green; join dropdown browser-checked (no submit). Next: decide whether 'New Jersey' and 'New Jersey (excl. JC)' should merge.

### 12-08 15:00 UTC — Gala form: Team auto-filled from District
Changed: `teamFromDistrict()` maps `members.District` → gala Team; prefilled for signed-in members (`me.team`) and for anonymous registrants once ID + last name match (`check-members` now returns `teams[]`, matched rows only); never overwrites a picked team.
Status: jest 1426 + tsc + lint + build green; not browser-checked; PR #81 (merged with main; all 11 `lib/districts.ts` values map). Next: merge.

### 12-08 04:45 UTC — mmr-admin: unknown URLs return 404, not 500
Changed: `helpers.register_error_handlers` catch-all now passes Flask `HTTPException`s through with their own code (404/405/abort(4xx)) as JSON; real crashes stay 500 and are now logged with the path; `tests/test_error_handlers.py` (5).
Status: full mmr-admin pytest 1669 green; `test_imports.py` fails identically on main (shared modules not synced locally). Next: after deploy, `curl admin.mmrunners.org/no-such-page-xyz` → 404.
