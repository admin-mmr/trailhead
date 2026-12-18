### 12-17 18:00 UTC — gala guest age groups (youth $30, under-5 free)
Changed: age choice per guest (18+ / 5–17 half price / under 5 = no registration), V046 adds `gala_events.youth_price` + `price_type` 'youth'; Wendy (A0001) already in `admin_users`. Status: V046 APPLIED to prod 12-18 04:19 UTC; PR open, jest 1483 pass, lint + build clean. Next: merge.

### 12-09 UTC — District 'New Jersey' merged into 'New Jersey (excl. JC)'
Changed: PROD DATA 12-08 — 24 members 'New Jersey' → 'New Jersey (excl. JC)' (revert `db/archive/REVERT_district_merge_nj_20261208.sql`); `lib/districts.ts` drops 'New Jersey' (10 districts), so join/profile/family dropdowns and the APIs no longer accept it.
Status: jest + tsc + build green on current main. Gala `teamFromDistrict` already maps the merged name to the New Jersey team.

### 12-08 UTC — Self-serve "Add a family member" on the portal dashboard
Changed: `FamilyCard` + `GET/POST /api/members/me/family` + `lib/db/family-self.ts` + `lib/family-shared.ts`; active family members add people (active at once, max 4, existing email moved in only on name match / no other family / not paid longer); roster email to whole family.
Status: jest 1424 + tsc + lint + build green; UPDATE EXPLAINed against prod (no write); not tried signed-in in a browser; committed 7c7bf30. Next: add Jason Wang to B087 via the card as the first real use.
