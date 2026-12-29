# Misty Mountain Runners — Web Apps

**Organization**: Misty Mountain Runners (MMR) | [mmrunners.org](https://mmrunners.org)
**Type**: Chinese-American running nonprofit, New York
**Tech lead**: Cathy Lin

> **Note**: This is part of the **trailhead monorepo**. For context on how web-apps integrates with photo-manager and basecamp, see [`../MONOREPO.md`](../MONOREPO.md). For deployment instructions, see [`../DEPLOYMENT.md`](../DEPLOYMENT.md).

---

## Repository Structure

```
web-apps/
├── mmr-webapp/          Next.js 14 app — new website, member portal, Azure backend
├── gas/
│   ├── membership/      Google Apps Script — membership management (legacy/parallel)
│   └── nyrr/            Google Apps Script — NYRR data sync
├── events/              Meipian-extracted event posts (yyyymmdd-event-name/)
├── partner/
│   └── 湘舍动公益文件系统/  Partner nonprofit — Google Drive file system project
├── docs/                Repo-wide documentation, planning, Azure guides
│   ├── azure/           Azure + GitHub setup manuals, migration guides, roadmap
│   ├── membership/      Membership blueprint, website prototype
│   ├── assets/          Shared image assets (QR codes, logos)
│   └── prd-archive/     Old PRD versions (PRDv1–PRDv4)
└── scripts/             Utility scripts (Meipian extractor, codebase snapshot)
```

---

## Sub-Projects

### mmr-webapp — New Website & Backend
Next.js 14 app with Azure backend, replacing the legacy GAS system.
Auto-deploys to Azure Static Web Apps on every push to `main`.

**Quick start:**
```bash
cd web-apps/mmr-webapp              # From trailhead root
cp .env.local.example .env.local   # fill in secrets — never commit this file
npm install
npm run dev                         # http://localhost:3000
```

Full technical reference: [`mmr-webapp/MMR_PROJECT_BRIEF.md`](mmr-webapp/MMR_PROJECT_BRIEF.md)
Living product spec: [`mmr-webapp/docs/PRD_v5.md`](mmr-webapp/docs/PRD_v5.md)

---

### gas/membership — Sheet webhook & jobs (GAS)
Google Apps Script running against the Membership Master Google Sheet. It has no pages: `doPost` is the webhook (Sheet sync
and email), some functions run from triggers or by hand, and `doGet` answers every visit with a plain-text notice pointing to
https://my.mmrunners.org/login and `/join`. Keep `doGet` on `ContentService`, never `HtmlService`.

```bash
cd web-apps/gas/membership          # From trailhead root
npm install
npm run build:copy && npm run push  # uploads code only — the live app does not change yet
```

To go live: Apps Script editor → Deploy → Manage deployments → edit the existing deployment → Version: New version → Deploy.
Do it for every active deployment (an old one keeps running old code), signed in as the account that owns it.
"Who has access" must stay **Anyone** (no Google sign-in). `appsscript.json` says `ANYONE`, which means "anyone with a Google
account", so do not use `clasp deploy` / `clasp update-deployment` here: it could lock out the webhook (`doPost`).

#### Webhook secret (`doPost`)

Every webhook request needs the shared secret in its JSON body. The script checks it in `src/webhook_auth.ts`.

| Where | Name |
|---|---|
| Apps Script → Project Settings → Script Properties | `WEBHOOK_SECRET` |
| Same place, only during rollout or rollback | `WEBHOOK_SECRET_MODE` = `report` (log bad requests, let them through) |
| Azure App Service `mmr-nyrr-viewer` and Static Web App `mmr-webapp` | `GAS_WEBHOOK_SECRET` |
| Local macOS Keychain | `MMR_GAS_WEBHOOK_SECRET` |

Never put it in the repo, the Sheet or the MySQL `config` table. **Without `report` mode the script rejects any request that
lacks the right secret, and with no `WEBHOOK_SECRET` set it rejects everything.** So the order below matters.

**First rollout**

One deployment (step 4) covers closed signup, the webhook secret and the retired member pages.

1. Create the secret in Keychain (nothing is printed):
   ```bash
   security add-generic-password -U -a "$USER" -s MMR_GAS_WEBHOOK_SECRET -w "$(openssl rand -hex 32)"
   ```
2. Merge the code. The two Azure apps deploy themselves; with no setting yet, they behave as before.
3. Copy the secret, then in the Apps Script editor add **both** Script Properties: `WEBHOOK_SECRET` (paste) and
   `WEBHOOK_SECRET_MODE` = `report`. Do this before step 4.
   ```bash
   security find-generic-password -s MMR_GAS_WEBHOOK_SECRET -w | tr -d '\n' | pbcopy
   ```
4. Deploy the script:
   1. **Check that members who are only in the Sheet can sign in to the webapp.** It looks people up by email in MySQL
      `members`; "Forgot password" sends nothing to an unknown address and does not say so. Download the Sheet's `Main` tab as
      CSV to `~/Downloads/main.csv`, then list the rows MySQL does not have (this only reads):
      ```bash
      mysql --login-path=mmr -D mmrdb -N -e "SELECT MemberID, IFNULL(Email,'') FROM members" > ~/Downloads/members.tsv
      ```
      ```bash
      python3 - ~/Downloads/main.csv ~/Downloads/members.tsv <<'PY'
      import csv, sys
      db = dict((l.rstrip('\n').split('\t') + [''])[:2] for l in open(sys.argv[2], encoding='utf-8'))
      emails = {e.strip().lower() for e in db.values()}
      for r in list(csv.reader(open(sys.argv[1], encoding='utf-8-sig')))[1:]:
          mid, email = r[0].strip(), r[4].strip().lower()
          if mid not in db: print(mid, 'not in MySQL', email)
          elif email and email not in emails: print(mid, 'email differs: Sheet', email, '| MySQL', db[mid])
      PY
      ```
      Fix every line it prints before going on:
      - `not in MySQL`: add them with "Insert Members" in the admin's Sync tab (it only inserts new MemberIDs).
      - `email differs`: compare the names first. Same person: correct the email in the admin. A different person: the ID was
        used twice, so leave that MySQL record alone and add the Sheet member as a new member with a new ID.

      Then have one of those members sign in at `/login`, with "Forgot password" if they have no password yet. Delete both files.
   2. In Apps Script → Triggers, write down which function each trigger runs. The push in 4.4 replaces all the code in the
      project, and triggers use the new code straight away. A trigger whose function is not in `src/` will fail.
   3. In Deploy → Manage deployments, find the deployment the webhook uses. Its ID is in this URL (also check `GAS_WEBHOOK_URL`
      in both Azure apps; if set, it is used instead):
      ```bash
      mysql --login-path=mmr -D mmrdb -N -e "SELECT ConfigValue FROM config WHERE ConfigKey='SheetsWebhookUrl'"
      ```
      **Never archive that one**: email and sync would stop.
   4. From an up-to-date `main`, build and push (commands above).
   5. Update **every active deployment** to a new version (steps above; keep "Anyone"), or archive it if nothing uses it.
      A deployment left on an old version keeps serving the old pages and does not check the secret.
   6. Open each remaining deployment URL in a private window, once as it is and once with `?page=login`. Both must show the
      plain-text notice.

   Do all of this before step 5: the old script writes the start of each request, secret included, to its log.
5. Give both Azure apps the secret. This restarts them, so not during a sync:
   ```bash
   az webapp config appsettings set --name mmr-nyrr-viewer --resource-group mmr-resources -o none --settings GAS_WEBHOOK_SECRET="$(security find-generic-password -s MMR_GAS_WEBHOOK_SECRET -w)"
   ```
   ```bash
   az staticwebapp appsettings set --name mmr-webapp --resource-group mmr-resources -o none --setting-names GAS_WEBHOOK_SECRET="$(security find-generic-password -s MMR_GAS_WEBHOOK_SECRET -w)"
   ```
   Both of these must print `64`:
   ```bash
   az webapp config appsettings list --name mmr-nyrr-viewer --resource-group mmr-resources --query "[?name=='GAS_WEBHOOK_SECRET'].value | [0] | length(@)"
   ```
   ```bash
   az staticwebapp appsettings list --name mmr-webapp --resource-group mmr-resources --query "length(properties.GAS_WEBHOOK_SECRET)"
   ```
6. Run a Full Sync in the admin and send yourself one webapp email (a password reset). In Apps Script → Executions, the
   `doPost` logs should show `[webhook-auth] OK` for `write_range`, `read_range`, `update_transaction_meta` and `email_send`.
   `WOULD REJECT` means a caller is missing the secret; fix it before going on. Otherwise do step 7 the same day: the repo is
   public, so keep the time between merging and enforcing short. (If Executions shows no log lines for `doPost`, rely on step 7 and its rollback.)
7. Enforce: delete `WEBHOOK_SECRET_MODE`. No deploy is needed. Straight away, repeat the Full Sync and the email. Check the
   per-operation results: the final "Full Sync Complete" message appears even if one operation failed.
   Then check each deployment URL refuses a request with no secret. The answer must be `{"ok":false,"error":"unauthorized"}`;
   `Unknown action` means that deployment is not checking:
   ```bash
   curl -sL -H 'Content-Type: application/json' -d '{"action":"auth_check"}' "$DEPLOYMENT_URL"
   ```

**Rollback:** set `WEBHOOK_SECRET_MODE` = `report`. It works at once, with no deploy.
**Changing the secret:** set `report`, change it in Keychain, Script Properties and both Azure apps, repeat step 6, delete the mode.

---

### gas/nyrr — NYRR Data Sync GAS
Google Apps Script that syncs NYRR race results into Google Sheets for member portal display.

```bash
cd web-apps/gas/nyrr               # From trailhead root
npm install
npm run build:copy && npm run push
```

---

### events/ — Event Articles
Static HTML event posts extracted from Meipian. Each folder is named `yyyymmdd-event-slug/`:
```
events/20260222-lanshan-annual-gala/
events/20260301-washington-heights-5k/
events/20260315-nyc-half-marathon/
```
Use `scripts/extract_meipian.py` to extract new posts from Meipian URLs.

---

### partner/湘舍动公益文件系统
Collaboration with 湘舍动公益 nonprofit on a Google Drive file management system
for a race face-detection application. Work in progress — see development plan inside the folder.

---

## People & Access

| Person | GitHub | Azure | Google Sheets |
|---|---|---|---|
| Cathy Lin (tech lead) | ✅ Admin | ✅ Admin | ✅ |
| Volunteers (1–2) | — | ✅ Admin | ✅ |
| Volunteers (~10) | — | — | ✅ Read-only nightly export |
| Members | — | — | — (web portal only) |

---

## Key Links & Resources

| Resource | Value |
|---|---|
| Website | https://www.mmrunners.org |
| Azure resource group | `mmr-resources` |
| Azure Static Web App | `mmr-webapp` |
| MySQL server | `mmr-mysql.mysql.database.azure.com` / db: `mmrdb` |
| Storage account | `mmrunnersstorage` |
| Communication Services | `mmr-comms` |
| Zelle | `runningmmr@gmail.com` |
| Venmo | `@MistyMountainRunners` |

---

## .gitignore — What Must Never Be Committed

| Pattern | Reason |
|---|---|
| `.env.local`, `.env` | Contains secrets (DB password, JWT secret, API keys) |
| `node_modules/` | Install locally via `npm install` |
| `.DS_Store`, `Thumbs.db` | macOS/Windows OS junk |
| `~$*.docx`, `~$*.xlsx` | Word/Excel temp lock files |
| `.next/`, `dist/`, `build/`, `out/` | Build artifacts |
| `coverage/` | Test output |

**If `.DS_Store` was already committed**, remove it from tracking:
```bash
git rm --cached .DS_Store
git rm --cached "**/.DS_Store"
git commit -m "chore: remove .DS_Store from tracking"
```

---

## License
MIT — see [LICENSE](LICENSE)
