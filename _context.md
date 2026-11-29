### 11-29 UTC — Public bilingual `/strength-training` page
Changed: NEW `app/(public)/strength-training/{page.tsx,exercises.ts}` — single-leg glute/leg routine for runners from a member's WeChat post (7 core + 3 optional, YouTube demo links w/ start time), EN/中文 via `useLang` + `bi()`; nav link `nav.strength` (Strength / 力量训练).
Status: tsc + lint + `npm run build` green; verified in browser both languages. Next: have a native speaker check the Chinese exercise names; decide if it stays in top nav vs home Explore tiles.

### 10-28 UTC — mmr-admin `/district/<name>` member-count page (e.g. /district/Brooklyn)
Changed: NEW `mmr-admin/api_district_count.py` — admin-only server-rendered page, big count for `?status=active|inactive` (default active, exact `members.Status`, so lifetime/expired show only in the breakdown line); toggle is plain links, every view bookmarkable. `login_required` now saves the requested GET path in `session['login_next']` and OAuth/password sign-in return there (`_pop_login_next`, same-site paths only). Complements #45's `/#district/Brooklyn` list deep link (hash survives via sessionStorage; both mechanisms coexist).
Status: 16 new tests (`tests/test_district_count.py`) + auth matrix + coverage registry; verified locally against prod data (Brooklyn 31 active / 3 inactive). Next: deploys with the PR merge — check https://admin.mmrunners.org/district/Brooklyn after the Azure deploy run.

### 10-26 UTC — mmr-admin: admin role required on every non-public route
Changed: Any member with a portal `password_hash` could sign in at admin.mmrunners.org (`/auth/password` → role `'none'`) and, since most routes were `@login_required`-only, read every member's PII via `/api/district/*` + CSV exports and the Data Browser (`/api/tables/members`, incl. `password_hash`), or repoint the DB (`/api/connection/set`). Added `@require_role('admin')` to all 53 such routes (only `/api/me` stays login-only); `/` now shows a "No admin access" page (403) for role `'none'`. `test_auth_matrix.py` now enforces admin-by-default via `LOGIN_ONLY_ROUTES`.
Status: `pytest mmr-admin/tests` green (1609 passed). Not deployed.
Next: consider `super_admin` for `/api/connection/set`; escape `error` in `render_login()` (reflected into `/login?error=` HTML).
