"""
Shared secret for calls to the Apps Script webhook (doPost).

Apps Script cannot read request headers in doPost, so the secret travels in the
JSON body as `secret`. The script checks it against its WEBHOOK_SECRET script
property (web-apps/gas/membership/src/webhook_auth.ts).

Every POST to the webhook must go through with_webhook_secret(). Call it inside
the requests.post(...) call, so the secret never reaches a logged payload.

Environment:
    GAS_WEBHOOK_SECRET — App Service setting; Keychain MMR_GAS_WEBHOOK_SECRET
                         locally (load-env.sh). Never the MySQL config table,
                         which admins can read in the UI.
"""
from __future__ import annotations

import logging
import os
from typing import Any, Dict

logger = logging.getLogger(__name__)

# Must equal WEBHOOK_UNAUTHORIZED in webhook_auth.ts.
UNAUTHORIZED = 'unauthorized'


class GasUnauthorizedError(Exception):
    """The Apps Script webhook refused our secret. Retrying cannot help."""


def with_webhook_secret(payload: Dict[str, Any]) -> Dict[str, Any]:
    """Return a copy of payload carrying the secret. The input is not modified."""
    secret = os.environ.get('GAS_WEBHOOK_SECRET', '').strip()
    if not secret:
        logger.warning('GAS_WEBHOOK_SECRET is not set; the webhook will refuse this call once it enforces')
        return dict(payload)
    return {**payload, 'secret': secret}


def raise_if_unauthorized(body: Dict[str, Any]) -> None:
    """Refusals arrive as HTTP 200 with {"ok": false}, so check the body."""
    if not body.get('ok') and body.get('error') == UNAUTHORIZED:
        raise GasUnauthorizedError(
            'Apps Script refused the webhook secret: GAS_WEBHOOK_SECRET is missing or '
            'does not match the WEBHOOK_SECRET script property'
        )
