### 12-05 UTC — "Event registration" links + My registrations & payments page
Changed: `/portal/registrations` (events upcoming/past, membership status + payment history, donations; `lib/db/my-history.ts`); fixed dashboard payment card (read wrong columns); `getOpenRegistrations()` + `components/events/EventRegistrations.tsx`; band under the home hero and dashboard card per open real event; admin status/close revalidates `/` + tag; navbar "Gala 2027" pill (5-min cache); Login returns to the current page.
Status: jest 1386 + tsc + lint + build green; queries run read-only on prod; not browser-checked (gala-2027 still draft). Next: "Show page" for gala-2027 in /admin/gala after the test run.

### 12-04 UTC — Gala: edit paid registration (add+remove nets), find-my-registration link
Changed: `MIGRATION_V045` (`gala_orders.credit_amount`, `gala_order_removals`, refund kind `change`) applied 12-04 18:51; one edit may add + remove guests — net > 0 pays the difference (no fee), = 0 settles instantly, < 0 refunds difference − $5; signed-in member finds a registration made signed-out (registrant MemberID); `POST /api/gala/[slug]/find-registration` emails a private link to the registrant address.
Status: jest 1368 + tsc + lint + build green; not browser-checked; nothing committed. Next: rehearse permutations on gala-2027-test.

### 12-04 UTC — Gala: cancel / remove guests with refund − $5; badge + O→0 fixes
Changed: `MIGRATION_V044` (`cancel_deadline`, `attendees.cancelled_at`, `gala_refunds`); `POST /api/gala/[slug]/cancel`, `CancelPanel`, admin deadline + refunds card + retry; guest price badge moved under its member ID field; member IDs normalise O→0, I/L→1.
Status: jest 1240 + tsc + lint + build green; V044 applied to prod 12-04 + verified; not browser-checked. Next: set test-event deadline, rehearse on gala-2027-test.
