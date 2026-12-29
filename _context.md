### 12-29 04:30 UTC — Full Sync button fixed; old GAS app closed and webhook enforcing
Changed: `api_sheets_sync_routes.py` imports `full_sync_all_operations` (Full Sync raised NameError) + `test_sync_routes_names.py`. PROD: Apps Script v145 live, v3 deployment archived, secret set in both Azure apps, report mode removed. PROD DATA: 3 Sheet-only signups added as A0676/A0679/A0680 with payments (Sheet still shows old IDs).
Status: webhook refuses missing/wrong secret, accepts the real one; pytest 1686 pass. Apps Script keeps no Cloud logs for these runs, so `[webhook-auth]` lines cannot be read.
Next: review the 6 Apps Script triggers that still use the Sheet (`sendRenewalReminders` first); repoint the old Google Sites `/join-us` page.

### 12-28 UTC — Old GAS membership app: member pages retired (code only)
Changed: `doGet` answers every GET with a plain-text EN+中文 notice linking to webapp /login and /join; `frontend/`, page-only server code and their tests removed; `doPost`, webhook secret and trigger/manual jobs unchanged; build clears `dist/`.
Status: gas jest 114 pass, coverage floors unchanged, build clean; not merged or deployed.
Next: `web-apps/README.md` "First rollout": one deployment covers signup, secret and pages; do the member sign-in check first.

### 12-28 UTC — Apps Script webhook requires a shared secret (code only)
Changed: `doPost` rejects requests without `WEBHOOK_SECRET`; Flask (3 call sites) + webapp email send `GAS_WEBHOOK_SECRET`; webhook handlers made private (`_`); request bodies no longer logged.
Status: gas jest 203, webapp jest 1486, pytest 1685 pass; not merged, deployed or configured yet.
Next: follow "Webhook secret" in `web-apps/README.md` in order (properties → deploy script → Azure settings → enforce).
