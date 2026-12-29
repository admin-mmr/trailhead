### 12-28 UTC — Old GAS membership app: new signup closed, sent to webapp /join
Changed: `createNewMember` creates nothing (returns `SIGNUP_MOVED`, EN+中文), `generateMemberID` removed; login/newmember/family pages link to my.mmrunners.org.
Status: jest 163 pass, build clean, pages checked in a browser with a stub; NOT deployed — signups stay open until a new Apps Script version is live.
Next: deploy via the Apps Script editor (steps in `web-apps/README.md`); repoint the old Google Sites `/join-us` page.

### 12-17 18:00 UTC — gala guest age groups (youth $30, under-5 free)
Changed: age choice per guest (18+ / 5–17 half price / under 5 = no registration), V046 adds `gala_events.youth_price` + `price_type` 'youth'; Wendy (A0001) already in `admin_users`. Status: V046 APPLIED to prod 12-18 04:19 UTC; PR open, jest 1483 pass, lint + build clean. Next: merge.

### 12-09 UTC — District 'New Jersey' merged into 'New Jersey (excl. JC)'
Changed: PROD DATA 12-08 — 24 members 'New Jersey' → 'New Jersey (excl. JC)' (revert `db/archive/REVERT_district_merge_nj_20261208.sql`); `lib/districts.ts` drops 'New Jersey' (10 districts), so join/profile/family dropdowns and the APIs no longer accept it.
Status: jest + tsc + build green on current main. Gala `teamFromDistrict` already maps the merged name to the New Jersey team.
