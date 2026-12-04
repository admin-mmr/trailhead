### 12-04 UTC — Gala: edit paid registration (add+remove nets), find-my-registration link
Changed: `MIGRATION_V045` (`gala_orders.credit_amount`, `gala_order_removals`, refund kind `change`) applied 12-04 18:51; one edit may add + remove guests — net > 0 pays the difference (no fee), = 0 settles instantly, < 0 refunds difference − $5; signed-in member finds a registration made signed-out (registrant MemberID); `POST /api/gala/[slug]/find-registration` emails a private link to the registrant address.
Status: jest 1368 + tsc + lint + build green; not browser-checked; nothing committed. Next: rehearse permutations on gala-2027-test.

### 12-04 UTC — Gala: cancel / remove guests with refund − $5; badge + O→0 fixes
Changed: `MIGRATION_V044` (`cancel_deadline`, `attendees.cancelled_at`, `gala_refunds`); `POST /api/gala/[slug]/cancel`, `CancelPanel`, admin deadline + refunds card + retry; guest price badge moved under its member ID field; member IDs normalise O→0, I/L→1.
Status: jest 1240 + tsc + lint + build green; V044 applied to prod 12-04 + verified; not browser-checked. Next: set test-event deadline, rehearse on gala-2027-test.

### 12-02 UTC — ACS email: V043 applied, existing Azure resources found, sender = admin@
Changed: V043 verified applied. Found March resources (`mmr` email service + `mmrunners.org` domain, `mmr-comm`) — reused, not recreated; added sender `admin` ("Misty Mountain Runners"). CLAUDE.md now lists the exact Squarespace DNS records.
Status: domain unverified (no DNS yet); `mmr-comm` linked only to the Azure test domain; email still via GAS. Next: teammate adds DNS → verify → link domain → quota request → SWA settings → `EMAIL_TRANSPORT=acs`.
