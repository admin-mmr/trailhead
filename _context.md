### 11-30 UTC — Early renewal for active members
Changed: Active members had no path to pay (navbar hides `/join`, dashboard linked it only ≤30 days out). NEW `portal/_components/RenewEarlyCard.tsx` on the dashboard previews `nextExpiration()` (current + 1yr) → `/join`; hidden for non-active + lifetime. CLAUDE.md: Mark Active → `MembershipYearEnd` confirmed intentional.
Status: 8 new jest tests + tsc + build green; not browser-checked logged in. Next: Zelle/Venmo early payers outside config renewal window need manual approve.

### 11-30 UTC — Google login fix + Lantern palette on leftover pages
Changed: Google OAuth "MMR Webapp" client (mmr-data-pipeline) lacked `https://my.mmrunners.org/api/auth/callback/google` → redirect_uri_mismatch; added in console (verified Google now accepts it). Webapp: `/membership/inactive`, FAQ, payment success, both payment-proof pages, portal headings + NYRR charts moved from old navy/orange hex to `lantern-*`/`brand-*` tokens; inactive-state copy no longer says "expired".
Status: tsc + build green; inactive/pending + FAQ checked in browser (mocked session). Next: merge + deploy; portal pages still use gray-50 canvas (separate, larger restyle).

### 11-30 UTC — Portal links to `/strength-training`
Changed: Portal sidebar entry (Dumbbell icon, under NYRR Results) + dashboard Quick links card, both pointing at the public `/strength-training` page (no portal copy, stays ungated).
Status: tsc + lint + build green, jest 1061 pass. Not browser-checked logged in (would need prod login). Next: confirm on the PR preview / prod after deploy.
