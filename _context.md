### 12-07 22:00 UTC — District page: member roster + district dropdown
Changed: `mmr-admin/api_district_count.py` `/district/<name>?status=active|inactive` renders a roster table under the number + a district dropdown (counts per status, biggest first); new `GET /district[?name=]` picker/redirect; lookup now case-insensitive via one all-districts query.
Status: full mmr-admin pytest 1664 green; all views rendered vs prod (read-only). PR #73. Next: merge near-duplicate District spellings (NJ, Nassau, Great Neck Long Island…).

### 12-06 UTC — Find my member ID page, gala lookup link + guest autocomplete, event status in portal
Changed: public `/member-lookup` (masked results, "Email me" sends full ID to the address on file, `member_id_lookup` email, 10-min cooldown); gala form "Look it up" link + signed-in guest member picker; `searchMembers` multi-word + district; `/portal/registrations` lists open events not yet registered; dashboard cards show registered/guest/waitlist/unpaid.
Status: jest 1404 + tsc + lint + build green; lookup page + gala link browser-checked vs prod (read-only, no email sent); signed-in picker/portal not browser-checked; nothing committed. Next: send one real "Email me" to an admin record to see the mail.

### 12-05 UTC — "Event registration" links + My registrations & payments page
Changed: `/portal/registrations` (events upcoming/past, membership status + payment history, donations; `lib/db/my-history.ts`); fixed dashboard payment card (read wrong columns); `getOpenRegistrations()` + `components/events/EventRegistrations.tsx`; band under the home hero and dashboard card per open real event; admin status/close revalidates `/` + tag; navbar "Gala 2027" pill (5-min cache); Login returns to the current page.
Status: jest 1386 + tsc + lint + build green; queries run read-only on prod; not browser-checked (gala-2027 still draft). Next: "Show page" for gala-2027 in /admin/gala after the test run.
