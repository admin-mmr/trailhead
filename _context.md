### 12-08 UTC — Self-serve "Add a family member" on the portal dashboard
Changed: `FamilyCard` + `GET/POST /api/members/me/family` + `lib/db/family-self.ts` + `lib/family-shared.ts`; active family members add people (active at once, max 4, existing email moved in only on name match / no other family / not paid longer); roster email to whole family.
Status: jest 1424 + tsc + lint + build green; UPDATE EXPLAINed against prod (no write); not tried signed-in in a browser; uncommitted. Next: add Jason Wang to B087 via the card as the first real use.

### 12-06 UTC — Find my member ID page, gala lookup link + guest autocomplete, event status in portal
Changed: public `/member-lookup` (masked results, "Email me" sends full ID to the address on file, `member_id_lookup` email, 10-min cooldown); gala form "Look it up" link + signed-in guest member picker; `searchMembers` multi-word + district; `/portal/registrations` lists open events not yet registered; dashboard cards show registered/guest/waitlist/unpaid.
Status: jest 1404 + tsc + lint + build green; lookup page + gala link browser-checked vs prod (read-only, no email sent); signed-in picker/portal not browser-checked; nothing committed. Next: send one real "Email me" to an admin record to see the mail.
12-08: navbar "Find my ID / 查会员号" (signed-out only); GAS transport now throws on 200+`{ok:false}` (failed sends were logged `sent`); lookup returns `send_failed`. Uncommitted.

### 12-05 UTC — "Event registration" links + My registrations & payments page
Changed: `/portal/registrations` (events upcoming/past, membership status + payment history, donations; `lib/db/my-history.ts`); fixed dashboard payment card (read wrong columns); `getOpenRegistrations()` + `components/events/EventRegistrations.tsx`; band under the home hero and dashboard card per open real event; admin status/close revalidates `/` + tag; navbar "Gala 2027" pill (5-min cache); Login returns to the current page.
Status: jest 1386 + tsc + lint + build green; queries run read-only on prod; not browser-checked (gala-2027 still draft). Next: "Show page" for gala-2027 in /admin/gala after the test run.
