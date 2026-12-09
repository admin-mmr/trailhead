### 12-08 UTC — Self-serve "Add a family member" on the portal dashboard
Changed: `FamilyCard` + `GET/POST /api/members/me/family` + `lib/db/family-self.ts` + `lib/family-shared.ts`; active family members add people (active at once, max 4, existing email moved in only on name match / no other family / not paid longer); roster email to whole family.
Status: jest 1424 + tsc + lint + build green; UPDATE EXPLAINed against prod (no write); not tried signed-in in a browser; committed 7c7bf30. Next: add Jason Wang to B087 via the card as the first real use.

### 12-08 21:30 UTC — Gala: skip already-paid in reminders; cancel unpaid registrations (user + admin)
Changed: `paidElsewhereSql()` (new `lib/db/gala/paid-elsewhere.ts`) used by `ordersToRemind`, `getGalaStats` (`pending.paidElsewhere`) and `listGalaOrders` (`paidElsewhere`, shown in OrdersTable/StatsTiles). Trigger: A0388 had an abandoned checkout GALA-2RZV6C3T + paid GALA-NW3BSC6G (one $60 charge, no money issue).
Also: registrant "Cancel this registration (not paid)" button (confirm) and admin per-order cancel → `expired` via `cancelPendingOrder()` + `POST /api/admin/gala/[slug]/cancel-order`.
Status: paid-elsewhere SQL run read-only on prod; jest 1453 + tsc + lint + build green; branch `claude/gala-reminders-skip-paid`, uncommitted; not browser-checked. Next: commit + PR on request.

### 12-08 15:10 UTC — Districts cleaned up + fixed list in join/profile
Changed: PROD DATA — 10 members re-districted (NYC/Bronx→Manhattan, NJ→New Jersey (excl. JC), Nassau/Suffolk County/Mineola…→Long Island, Great Neck Long Island→Great Neck); revert `db/archive/REVERT_district_cleanup_20261208.sql`. `lib/districts.ts` (11 values) + `components/member/DistrictSelect.tsx` replace free text in `/join` + profile; enroll, payments/submit, members/me validate via `districtSchema`.
Status: jest 1437 + tsc + lint + build green; join dropdown browser-checked (no submit). Next: decide whether 'New Jersey' and 'New Jersey (excl. JC)' should merge.
