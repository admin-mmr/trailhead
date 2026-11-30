### 11-30 UTC — Google login fix + Lantern palette on leftover pages
Changed: Google OAuth "MMR Webapp" client (mmr-data-pipeline) lacked `https://my.mmrunners.org/api/auth/callback/google` → redirect_uri_mismatch; added in console (verified Google now accepts it). Webapp: `/membership/inactive`, FAQ, payment success, both payment-proof pages, portal headings + NYRR charts moved from old navy/orange hex to `lantern-*`/`brand-*` tokens; inactive-state copy no longer says "expired".
Status: tsc + build green; inactive/pending + FAQ checked in browser (mocked session). Next: merge + deploy; portal pages still use gray-50 canvas (separate, larger restyle).

### 11-30 UTC — Portal links to `/strength-training`
Changed: Portal sidebar entry (Dumbbell icon, under NYRR Results) + dashboard Quick links card, both pointing at the public `/strength-training` page (no portal copy, stays ungated).
Status: tsc + lint + build green, jest 1061 pass. Not browser-checked logged in (would need prod login). Next: confirm on the PR preview / prod after deploy.

### 11-29 UTC — NYRR upcoming-race discovery rebuilt on public Haku event pages
Changed: events/search only lists races after results post; the Haku widget 500s since nyrr.org's Astro rebuild (~Aug) and www.nyrr.org is Queue-it-gated, so the calendar had 0 future races. NEW `mmr-admin/nyrr_haku_upcoming.py` probes `events.nyrr.org/<slug>` (schema.org Event JSON-LD; slugs derived from our race history + reconcile notes + `SEED_SLUGS`/`NYRR_HAKU_EXTRA_SLUGS`), wired into weekly `run_discovery` + `POST /api/discover-upcoming`. Discovery now adopts a matching slug row instead of duplicating it; reconcile merges slug duplicates (moves RSVPs, refuses if runners) and runs BEFORE finisher loading.
Status: pytest 1628 passed; live dry run finds 8 races Dec 5 → May 15 (Corbitt, Frosty, Midnight Run, Kleinerman, Al Gordon, Wash Hts, NYC Half, Brooklyn Half). In PR #49, not deployed; prod not written. Also NEW member page `/portal/marathons` (Boston-qualifier standards + 8 tri-state marathons, data in `lib/marathons.ts`, re-verify each fall), linked from sidebar + Race Calendar.
Next: deploy mmr-admin, then run "Discover upcoming" once (or wait for Mon 06:00 UTC); Fred Lebow Half + BK 5K Haku slugs unknown — add via `slugs` body when found.
