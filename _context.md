### 11-30 UTC — Early renewal for active members
Changed: Active members had no path to pay (navbar hides `/join`, dashboard linked it only ≤30 days out). NEW `portal/_components/RenewEarlyCard.tsx` on the dashboard previews `nextExpiration()` (current + 1yr) → `/join`; hidden for non-active + lifetime. CLAUDE.md: Mark Active → `MembershipYearEnd` confirmed intentional.
Status: 8 new jest tests + tsc + build green; not browser-checked logged in. Stripe go-live verified (SWA live key + 38-char whsec, live endpoint active); CLAUDE.md landmine corrected. Next: first live card payment = first e2e test; Zelle/Venmo early payers outside renewal window need manual approve.

### 11-30 UTC — Inline YouTube players on `/strength-training`
Changed: "Watch demo" buttons → inline `youtube-nocookie` iframes (YouTube's own cover + play button, `loading="lazy"`, NO autoplay per user; Shorts get a 9:16 box). NEW `lib/youtube.ts` (parse watch/youtu.be/shorts + `t=` start, 11-char id whitelist) + `__tests__/lib/youtube.test.ts`.
Status: build green, jest 1068 pass, verified in browser (cover shown, paused, start=313 honoured). Next: none.

### 11-30 UTC — Google login fix + Lantern palette on leftover pages
Changed: Google OAuth "MMR Webapp" client (mmr-data-pipeline) lacked `https://my.mmrunners.org/api/auth/callback/google` → redirect_uri_mismatch; added in console (verified Google now accepts it). Webapp: `/membership/inactive`, FAQ, payment success, both payment-proof pages, portal headings + NYRR charts moved from old navy/orange hex to `lantern-*`/`brand-*` tokens; inactive-state copy no longer says "expired".
Status: tsc + build green; inactive/pending + FAQ checked in browser (mocked session). Next: merge + deploy; portal pages still use gray-50 canvas (separate, larger restyle).
