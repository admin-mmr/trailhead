### 12-28 UTC — Old GAS membership app: member pages retired (code only)
Changed: `doGet` answers every GET with a plain-text EN+中文 notice linking to webapp /login and /join; `frontend/`, page-only server code and their tests removed; `doPost`, webhook secret and trigger/manual jobs unchanged; build clears `dist/`.
Status: gas jest 114 pass, coverage floors unchanged, build clean; not merged or deployed.
Next: `web-apps/README.md` "First rollout": one deployment covers signup, secret and pages; do the member sign-in check first.

### 12-28 UTC — Apps Script webhook requires a shared secret (code only)
Changed: `doPost` rejects requests without `WEBHOOK_SECRET`; Flask (3 call sites) + webapp email send `GAS_WEBHOOK_SECRET`; webhook handlers made private (`_`); request bodies no longer logged.
Status: gas jest 203, webapp jest 1486, pytest 1685 pass; not merged, deployed or configured yet.
Next: follow "Webhook secret" in `web-apps/README.md` in order (properties → deploy script → Azure settings → enforce).

### 12-28 UTC — Old GAS membership app: new signup closed, sent to webapp /join
Changed: `createNewMember` creates nothing (returns `SIGNUP_MOVED`, EN+中文), `generateMemberID` removed; login/newmember/family pages link to my.mmrunners.org.
Status: jest 163 pass, build clean, pages checked in a browser with a stub; NOT deployed — signups stay open until a new Apps Script version is live.
Next: deploy via the Apps Script editor (steps in `web-apps/README.md`); repoint the old Google Sites `/join-us` page.
