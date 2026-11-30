### 11-30 UTC — Portal links to `/strength-training`
Changed: Portal sidebar entry (Dumbbell icon, under NYRR Results) + dashboard Quick links card, both pointing at the public `/strength-training` page (no portal copy, stays ungated).
Status: tsc + lint + build green, jest 1061 pass. Not browser-checked logged in (would need prod login). Next: confirm on the PR preview / prod after deploy.

### 11-29 UTC — NYRR upcoming-race discovery rebuilt on public Haku event pages
Changed: events/search only lists races after results post; the Haku widget 500s since nyrr.org's Astro rebuild (~Aug) and www.nyrr.org is Queue-it-gated, so the calendar had 0 future races. NEW `mmr-admin/nyrr_haku_upcoming.py` probes `events.nyrr.org/<slug>` (schema.org Event JSON-LD; slugs derived from our race history + reconcile notes + `SEED_SLUGS`/`NYRR_HAKU_EXTRA_SLUGS`), wired into weekly `run_discovery` + `POST /api/discover-upcoming`. Discovery now adopts a matching slug row instead of duplicating it; reconcile merges slug duplicates (moves RSVPs, refuses if runners) and runs BEFORE finisher loading.
Status: pytest 1628 passed; live dry run finds 8 races Dec 5 → May 15 (Corbitt, Frosty, Midnight Run, Kleinerman, Al Gordon, Wash Hts, NYC Half, Brooklyn Half). In PR #49, not deployed; prod not written. Also NEW member page `/portal/marathons` (Boston-qualifier standards + 8 tri-state marathons, data in `lib/marathons.ts`, re-verify each fall), linked from sidebar + Race Calendar.
Next: deploy mmr-admin, then run "Discover upcoming" once (or wait for Mon 06:00 UTC); Fred Lebow Half + BK 5K Haku slugs unknown — add via `slugs` body when found.

### 11-29 UTC — Webapp: "find me in one race" NYRR self-linking
Changed: Unlinked members on `/portal/nyrr` pick one past race + enter bib OR name & age → found / not_found / ambiguous / taken; confirm links that row (`lib/db/nyrr-race-match.ts`, `/api/members/me/nyrr-match` + `/confirm`), saves NYRRRunnerName (+ YearBorn from event_year−age if empty), then offers other-race candidates. Old name+birth-year search kept as 2nd tab; checklist extracted to `CandidateList.tsx`.
Status: jest 1053 pass, lint + build green, SQL verified read-only on prod (bib via `uq_event_bib`, ~1s). Not browser-tested (would write prod links). No migration.
Next: click through on staging/prod with a disposable member; consider rate-limiting the lookup.
