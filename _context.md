### 12-28 UTC — Apps Script webhook requires a shared secret (code only)
Changed: `doPost` rejects requests without `WEBHOOK_SECRET`; Flask (3 call sites) + webapp email send `GAS_WEBHOOK_SECRET`; webhook handlers made private (`_`); request bodies no longer logged.
Status: gas jest 203, webapp jest 1486, pytest 1685 pass; not merged, deployed or configured yet.
Next: follow "Webhook secret" in `web-apps/README.md` in order (properties → deploy script → Azure settings → enforce).

### 12-28 UTC — Old GAS membership app: new signup closed, sent to webapp /join
Changed: `createNewMember` creates nothing (returns `SIGNUP_MOVED`, EN+中文), `generateMemberID` removed; login/newmember/family pages link to my.mmrunners.org.
Status: jest 163 pass, build clean, pages checked in a browser with a stub; NOT deployed — signups stay open until a new Apps Script version is live.
Next: deploy via the Apps Script editor (steps in `web-apps/README.md`); repoint the old Google Sites `/join-us` page.

### 12-17 18:00 UTC — gala guest age groups (youth $30, under-5 free)
Changed: age choice per guest (18+ / 5–17 half price / under 5 = no registration), V046 adds `gala_events.youth_price` + `price_type` 'youth'; Wendy (A0001) already in `admin_users`. Status: V046 APPLIED to prod 12-18 04:19 UTC; PR open, jest 1483 pass, lint + build clean. Next: merge.
