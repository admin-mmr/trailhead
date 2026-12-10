### 12-09 UTC — District 'New Jersey' merged into 'New Jersey (excl. JC)'
Changed: PROD DATA 12-08 — 24 members 'New Jersey' → 'New Jersey (excl. JC)' (revert `db/archive/REVERT_district_merge_nj_20261208.sql`); `lib/districts.ts` drops 'New Jersey' (10 districts), so join/profile/family dropdowns and the APIs no longer accept it.
Status: jest + tsc + build green on current main. Gala `teamFromDistrict` already maps the merged name to the New Jersey team.

### 12-08 UTC — Self-serve "Add a family member" on the portal dashboard
Changed: `FamilyCard` + `GET/POST /api/members/me/family` + `lib/db/family-self.ts` + `lib/family-shared.ts`; active family members add people (active at once, max 4, existing email moved in only on name match / no other family / not paid longer); roster email to whole family.
Status: jest 1424 + tsc + lint + build green; UPDATE EXPLAINed against prod (no write); not tried signed-in in a browser; committed 7c7bf30. Next: add Jason Wang to B087 via the card as the first real use.

### 12-08 21:30 UTC — Gala: skip already-paid in reminders; cancel unpaid registrations (user + admin)
Changed: `paidElsewhereSql()` (new `lib/db/gala/paid-elsewhere.ts`) used by `ordersToRemind`, `getGalaStats` (`pending.paidElsewhere`) and `listGalaOrders` (`paidElsewhere`, shown in OrdersTable/StatsTiles). Trigger: A0388 had an abandoned checkout GALA-2RZV6C3T + paid GALA-NW3BSC6G (one $60 charge, no money issue).
Also: registrant "Cancel this registration (not paid)" button (confirm) and admin per-order cancel → `expired` via `cancelPendingOrder()` + `POST /api/admin/gala/[slug]/cancel-order`.
Status: paid-elsewhere SQL run read-only on prod; jest 1453 + tsc + lint + build green; branch `claude/gala-reminders-skip-paid`, uncommitted; not browser-checked. Next: commit + PR on request.
