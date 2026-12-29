#!/usr/bin/env bash
# ============================================================
# start-dev.sh — Start Next.js dev server with secrets from Keychain
#
# Reads from macOS Keychain (source of truth) and merges with .env.local.
# Keychain values take precedence over anything in .env.local so the
# placeholder DATABASE_URL="" and GOOGLE_APPLICATION_CREDENTIALS="" in
# .env.local are always overridden at runtime.
#
# HOW TO USE:
#   chmod +x web-apps/mmr-webapp/start-dev.sh   # first time only
#   ./web-apps/mmr-webapp/start-dev.sh           # from repo root
#   cd web-apps/mmr-webapp && ./start-dev.sh     # or from here
#
# If you have an `mmr-web` shell alias, point it at this script:
#   alias mmr-web='cd ~/github/mmr/trailhead/web-apps/mmr-webapp && ./start-dev.sh'
#
# KEYCHAIN ENTRIES USED:
#   "MMR_DATABASE_URL"          — full mysql:// URL (primary)
#   "Mysql@<host>:3306"         — password only (mysql-mmr alias fallback)
#   "MMR_GOOGLE_CREDS_PATH"     — path to service account JSON (optional)
# ============================================================

set -euo pipefail

# ── Config — fallback values if password-only entry is used ─
DB_HOST="mmr-mysql-v4.mysql.database.azure.com"
DB_USER="mmradmin"
DB_NAME="mmrdb"
DB_PORT="3306"

# ── 1. Try Keychain entries in order ────────────────────────
#
#   Priority 1: MMR_DATABASE_URL  — stores the full mysql:// URL
#   Priority 2: Mysql@host:port   — stores just the password
#                                   (same entry the mysql-mmr alias uses)
#
STORED=""
FOUND_SERVICE=""

# Priority 1: full URL entry (no account needed)
VAL=$(security find-generic-password -s "MMR_DATABASE_URL" -w 2>/dev/null || true)
if [[ -n "$VAL" ]]; then
  STORED="$VAL"
  FOUND_SERVICE="MMR_DATABASE_URL"
fi

# Priority 2: password-only entry used by mysql-mmr alias
if [[ -z "$STORED" ]]; then
  VAL=$(security find-generic-password \
    -s "Mysql@${DB_HOST}:${DB_PORT}" -a "$DB_USER" -w 2>/dev/null || true)
  if [[ -n "$VAL" ]]; then
    STORED="$VAL"
    FOUND_SERVICE="Mysql@${DB_HOST}:${DB_PORT}"
  fi
fi

if [[ -z "$STORED" ]]; then
  echo ""
  echo "❌  No Keychain entry found."
  echo "    Tried: 'MMR_DATABASE_URL'  and  'Mysql@${DB_HOST}:${DB_PORT}' (acct: $DB_USER)"
  echo ""
  echo "    To see what's available:"
  echo "    security dump-keychain 2>/dev/null | grep -B2 'mmr\\|mysql\\|DATABASE'"
  echo ""
  exit 1
fi

# ── 2. Parse — stored value may be a full URL or just a password ─
if [[ "$STORED" == mysql://* ]]; then
  # Full URL stored — parse user, password, host, db out of it
  # so we can URL-encode the password and reassemble cleanly.
  PARSED=$(python3 - "$STORED" <<'PYEOF'
import sys
from urllib.parse import urlparse, quote

url = urlparse(sys.argv[1])
user     = url.username or ""
password = url.password or ""
host     = url.hostname or ""
port     = url.port or 3306
db       = url.path.lstrip("/")

# Re-encode password to be safe (it may contain special chars)
encoded_pass = quote(password, safe="")
print(f"mysql://{user}:{encoded_pass}@{host}:{port}/{db}")
PYEOF
  )
  export DATABASE_URL="$PARSED"
  echo "✓  DATABASE_URL parsed from Keychain entry '$FOUND_SERVICE'"

else
  # Plain password stored — URL-encode it and build the URL
  ENCODED_PASS=$(python3 -c \
    "import sys, urllib.parse; print(urllib.parse.quote(sys.argv[1], safe=''))" \
    "$STORED")
  export DATABASE_URL="mysql://${DB_USER}:${ENCODED_PASS}@${DB_HOST}:${DB_PORT}/${DB_NAME}"
  echo "✓  DATABASE_URL built from Keychain entry '$FOUND_SERVICE' (password not shown)"
fi

# ── 3. Google credentials path (optional) ───────────────────
GCREDS=$(security find-generic-password -s "MMR_GOOGLE_CREDS_PATH" -w 2>/dev/null || true)
if [[ -n "$GCREDS" ]]; then
  export GOOGLE_APPLICATION_CREDENTIALS="$GCREDS"
  echo "✓  GOOGLE_APPLICATION_CREDENTIALS set from Keychain"
else
  echo "⚠️  MMR_GOOGLE_CREDS_PATH not in Keychain — Google APIs may not work locally"
fi

# ── 3.5 Stripe keys (optional — card payments need them) ────
SKEY=$(security find-generic-password -s "MMR_STRIPE_SECRET_KEY" -w 2>/dev/null || true)
if [[ -n "$SKEY" ]]; then
  export STRIPE_SECRET_KEY="$SKEY"
  echo "✓  STRIPE_SECRET_KEY set from Keychain (${SKEY:0:8}…)"
else
  echo "⚠️  MMR_STRIPE_SECRET_KEY not in Keychain — Stripe checkout disabled locally"
fi

WHSEC=$(security find-generic-password -s "MMR_STRIPE_WEBHOOK_SECRET" -w 2>/dev/null || true)
if [[ -n "$WHSEC" ]]; then
  export STRIPE_WEBHOOK_SECRET="$WHSEC"
  echo "✓  STRIPE_WEBHOOK_SECRET set from Keychain"
else
  echo "⚠️  MMR_STRIPE_WEBHOOK_SECRET not in Keychain — webhook will 500."
  echo "    Get it via: stripe listen --forward-to localhost:3000/api/payments/stripe/webhook"
  echo "    then: security add-generic-password -U -a \"\$USER\" -s MMR_STRIPE_WEBHOOK_SECRET -w 'whsec_…'"
fi

# ── 3.55 Email transport (Azure Communication Services) ──────
# EMAIL_TRANSPORT stays 'gas' unless set. ⚠️ Local dev talks to PROD data —
# with acs selected, a local /join really emails the address you type.
ACS=$(security find-generic-password -s "MMR_ACS_CONNECTION_STRING" -w 2>/dev/null || true)
if [[ -n "$ACS" ]]; then
  export ACS_CONNECTION_STRING="$ACS"
  echo "✓  ACS_CONNECTION_STRING set from Keychain (EMAIL_TRANSPORT=${EMAIL_TRANSPORT:-gas})"
fi

# Apps Script webhook secret — the 'gas' transport is rejected without it.
GAS_SECRET=$(security find-generic-password -s "MMR_GAS_WEBHOOK_SECRET" -w 2>/dev/null || true)
if [[ -n "$GAS_SECRET" ]]; then
  export GAS_WEBHOOK_SECRET="$GAS_SECRET"
  echo "✓  GAS_WEBHOOK_SECRET set from Keychain"
else
  echo "⚠️  MMR_GAS_WEBHOOK_SECRET not in Keychain — email through Apps Script will be rejected"
fi

# ── 3.6 Session signing secrets (required for ANY local sign-in) ──
# AUTH_SECRET signs NextAuth's own cookies; JWT_SECRET signs the app session
# cookie that middleware.ts + lib/auth/session.ts verify. Without them every
# /api/auth/* call 500s with MissingSecret and sign-in silently never sticks.
# They only sign cookies THIS local server issues, so a random local value is
# correct — never copy the production values here. Generated once, then kept
# in Keychain so local sessions survive restarts.
load_or_create_secret() {
  local var="$1" service="$2" val
  val=$(security find-generic-password -s "$service" -w 2>/dev/null || true)
  if [[ -z "$val" ]]; then
    val=$(openssl rand -base64 32)
    security add-generic-password -U -a "$USER" -s "$service" -w "$val"
    echo "✓  $var generated (local-only) and saved to Keychain as $service"
  else
    echo "✓  $var set from Keychain"
  fi
  export "$var=$val"
}
load_or_create_secret AUTH_SECRET MMR_LOCAL_AUTH_SECRET
load_or_create_secret JWT_SECRET  MMR_LOCAL_JWT_SECRET

# ── 4. Start dev server ──────────────────────────────────────
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

echo ""
echo "🚀  Starting Next.js dev server…"
echo ""
exec npx next dev
