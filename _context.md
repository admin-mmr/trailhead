### 12-07 UTC — /admin/payouts: Stripe deposit breakdown for bank reconciliation
Changed: `/admin/payouts` lists Stripe payouts (= bank deposits) and, per payout, every payment/refund/fee matched to member + purpose (`lib/payouts/{breakdown,stripe}.ts`, `lib/db/payout-matches.ts`); CSV at `/api/admin/payouts/[id]/export`. Read-only Stripe calls.
Status: jest 1417 + tsc + build green; Stripe calls probed in test mode, SQL run read-only on prod (all 6 live Stripe payments match); page not browser-checked (needs admin sign-in); nothing committed. Next: open it signed in after deploy, give Vincent an admin login or the CSV.

### 12-06 UTC — Find my member ID page, gala lookup link + guest autocomplete, event status in portal
Changed: public `/member-lookup` (masked results, "Email me" sends full ID to the address on file, `member_id_lookup` email, 10-min cooldown); gala form "Look it up" link + signed-in guest member picker; `searchMembers` multi-word + district; `/portal/registrations` lists open events not yet registered; dashboard cards show registered/guest/waitlist/unpaid.
Status: jest 1404 + tsc + lint + build green; lookup page + gala link browser-checked vs prod (read-only, no email sent); signed-in picker/portal not browser-checked; nothing committed. Next: send one real "Email me" to an admin record to see the mail.

### 12-05 UTC — "Event registration" links + My registrations & payments page
Changed: `/portal/registrations` (events upcoming/past, membership status + payment history, donations; `lib/db/my-history.ts`); fixed dashboard payment card (read wrong columns); `getOpenRegistrations()` + `components/events/EventRegistrations.tsx`; band under the home hero and dashboard card per open real event; admin status/close revalidates `/` + tag; navbar "Gala 2027" pill (5-min cache); Login returns to the current page.
Status: jest 1386 + tsc + lint + build green; queries run read-only on prod; not browser-checked (gala-2027 still draft). Next: "Show page" for gala-2027 in /admin/gala after the test run.

