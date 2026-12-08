### 12-06 UTC — Find my member ID page, gala lookup link + guest autocomplete, event status in portal
Changed: public `/member-lookup` (masked results, "Email me" sends full ID to the address on file, `member_id_lookup` email, 10-min cooldown); gala form "Look it up" link + signed-in guest member picker; `searchMembers` multi-word + district; `/portal/registrations` lists open events not yet registered; dashboard cards show registered/guest/waitlist/unpaid.
Status: jest 1404 + tsc + lint + build green; lookup page + gala link browser-checked vs prod (read-only, no email sent); signed-in picker/portal not browser-checked; nothing committed. Next: send one real "Email me" to an admin record to see the mail.
12-08: navbar "Find my ID / 查会员号" (signed-out only); GAS transport now throws on 200+`{ok:false}` (failed sends were logged `sent`); lookup returns `send_failed`. Uncommitted.

### 12-05 UTC — "Event registration" links + My registrations & payments page
Changed: `/portal/registrations` (events upcoming/past, membership status + payment history, donations; `lib/db/my-history.ts`); fixed dashboard payment card (read wrong columns); `getOpenRegistrations()` + `components/events/EventRegistrations.tsx`; band under the home hero and dashboard card per open real event; admin status/close revalidates `/` + tag; navbar "Gala 2027" pill (5-min cache); Login returns to the current page.
Status: jest 1386 + tsc + lint + build green; queries run read-only on prod; not browser-checked (gala-2027 still draft). Next: "Show page" for gala-2027 in /admin/gala after the test run.

### 12-04 UTC — Gala: edit paid registration (add+remove nets), find-my-registration link
Changed: `MIGRATION_V045` (`gala_orders.credit_amount`, `gala_order_removals`, refund kind `change`) applied 12-04 18:51; one edit may add + remove guests — net > 0 pays the difference (no fee), = 0 settles instantly, < 0 refunds difference − $5; signed-in member finds a registration made signed-out (registrant MemberID); `POST /api/gala/[slug]/find-registration` emails a private link to the registrant address.
Status: jest 1368 + tsc + lint + build green; not browser-checked; nothing committed. Next: rehearse permutations on gala-2027-test.
