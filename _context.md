### 11-29 UTC — Webapp: "find me in one race" NYRR self-linking
Changed: Unlinked members on `/portal/nyrr` pick one past race + enter bib OR name & age → found / not_found / ambiguous / taken; confirm links that row (`lib/db/nyrr-race-match.ts`, `/api/members/me/nyrr-match` + `/confirm`), saves NYRRRunnerName (+ YearBorn from event_year−age if empty), then offers other-race candidates. Old name+birth-year search kept as 2nd tab; checklist extracted to `CandidateList.tsx`.
Status: jest 1053 pass, lint + build green, SQL verified read-only on prod (bib via `uq_event_bib`, ~1s). Not browser-tested (would write prod links). No migration.
Next: click through on staging/prod with a disposable member; consider rate-limiting the lookup.

### 11-29 UTC — Public bilingual `/strength-training` page
Changed: NEW `app/(public)/strength-training/{page.tsx,exercises.ts}` — single-leg glute/leg routine for runners from a member's WeChat post (7 core + 3 optional, YouTube demo links w/ start time), EN/中文 via `useLang` + `bi()`; nav link `nav.strength` (Strength / 力量训练).
Status: tsc + lint + `npm run build` green; verified in browser both languages. Next: have a native speaker check the Chinese exercise names; decide if it stays in top nav vs home Explore tiles.

### 10-28 UTC — mmr-admin `/district/<name>` member-count page (e.g. /district/Brooklyn)
Changed: NEW `mmr-admin/api_district_count.py` — admin-only server-rendered page, big count for `?status=active|inactive` (default active, exact `members.Status`, so lifetime/expired show only in the breakdown line); toggle is plain links, every view bookmarkable. `login_required` now saves the requested GET path in `session['login_next']` and OAuth/password sign-in return there (`_pop_login_next`, same-site paths only). Complements #45's `/#district/Brooklyn` list deep link (hash survives via sessionStorage; both mechanisms coexist).
Status: 16 new tests (`tests/test_district_count.py`) + auth matrix + coverage registry; verified locally against prod data (Brooklyn 31 active / 3 inactive). Next: deploys with the PR merge — check https://admin.mmrunners.org/district/Brooklyn after the Azure deploy run.
