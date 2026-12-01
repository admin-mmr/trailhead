### 12-01 00:47 UTC — NYRR: M2026 marathon reloaded + 9 errored events cleaned up
Changed: M2026 had 0 runners (processed 05-27, before race day, then marked Completed so the loader never went back) → reloaded via `--mode single`: 61,010 runners, 166 MMR-team, 21 auto-matched (first run lost its MySQL connection after a ~3h stall at age 56; rerun completed with no duplicates). Deleted 8 empty pre-race placeholder `nyrr_events` rows (4 duplicated races already loaded under real codes, 4 Summer Speed Series NYRR never posted results for); 26GM3 fixed from Error → Completed (218 runners were already loaded). Revert: `db/archive/REVERT_nyrr_error_cleanup_20261130.sql`.
Status: all 344 events Completed. Upcoming-race discovery was fixed separately in #49 (19ffa4b); as of the 11-30 check the DB still had 0 upcoming events, so confirm after its next scheduled run.
Next: admins should review the 145 unmatched MMR-team M2026 runners in the match queue.

### 11-30 UTC — Early renewal for active members
Changed: Active members had no path to pay (navbar hides `/join`, dashboard linked it only ≤30 days out). NEW `portal/_components/RenewEarlyCard.tsx` on the dashboard previews `nextExpiration()` (current + 1yr) → `/join`; hidden for non-active + lifetime. CLAUDE.md: Mark Active → `MembershipYearEnd` confirmed intentional.
Status: 8 new jest tests + tsc + build green; not browser-checked logged in. Stripe go-live verified (SWA live key + 38-char whsec, live endpoint active); CLAUDE.md landmine corrected. Next: first live card payment = first e2e test; Zelle/Venmo early payers outside renewal window need manual approve.

### 11-30 UTC — Inline YouTube players on `/strength-training`
Changed: "Watch demo" buttons → inline `youtube-nocookie` iframes (YouTube's own cover + play button, `loading="lazy"`, NO autoplay per user; Shorts get a 9:16 box). NEW `lib/youtube.ts` (parse watch/youtu.be/shorts + `t=` start, 11-char id whitelist) + `__tests__/lib/youtube.test.ts`.
Status: build green, jest 1068 pass, verified in browser (cover shown, paused, start=313 honoured). Next: none.
