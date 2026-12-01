### 11-30 UTC — Inline YouTube players on `/strength-training`
Changed: "Watch demo" buttons → inline `youtube-nocookie` iframes (YouTube's own cover + play button, `loading="lazy"`, NO autoplay per user; Shorts get a 9:16 box). NEW `lib/youtube.ts` (parse watch/youtu.be/shorts + `t=` start, 11-char id whitelist) + `__tests__/lib/youtube.test.ts`.
Status: build green, jest 1068 pass, verified in browser (cover shown, paused, start=313 honoured). Next: none.

### 11-30 UTC — Google login fix + Lantern palette on leftover pages
Changed: Google OAuth "MMR Webapp" client (mmr-data-pipeline) lacked `https://my.mmrunners.org/api/auth/callback/google` → redirect_uri_mismatch; added in console (verified Google now accepts it). Webapp: `/membership/inactive`, FAQ, payment success, both payment-proof pages, portal headings + NYRR charts moved from old navy/orange hex to `lantern-*`/`brand-*` tokens; inactive-state copy no longer says "expired".
Status: tsc + build green; inactive/pending + FAQ checked in browser (mocked session). Next: merge + deploy; portal pages still use gray-50 canvas (separate, larger restyle).

### 11-30 UTC — Portal links to `/strength-training`
Changed: Portal sidebar entry (Dumbbell icon, under NYRR Results) + dashboard Quick links card, both pointing at the public `/strength-training` page (no portal copy, stays ungated).
Status: tsc + lint + build green, jest 1061 pass. Not browser-checked logged in (would need prod login). Next: confirm on the PR preview / prod after deploy.
