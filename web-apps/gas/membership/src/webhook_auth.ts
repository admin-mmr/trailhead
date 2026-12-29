// ============================================================
// Shared-secret check for doPost (webhook.ts)
//
// The web app URL is public, so the URL alone proves nothing. Every caller
// sends the secret as `secret` in the JSON body (Apps Script cannot read
// request headers in doPost).
//
// Script Properties (Project Settings → Script Properties). Never put these in
// the repo or in the Sheet's Config tab:
//   WEBHOOK_SECRET       the shared value; callers hold it as GAS_WEBHOOK_SECRET
//   WEBHOOK_SECRET_MODE  'report' = log bad requests but let them through (rollout
//                        and rollback). Anything else, or absent = reject them.
//
// With no WEBHOOK_SECRET set and no report mode, every request is rejected.
//
// Every function here ends in "_" on purpose: that makes it private in Apps
// Script. Keep it that way.
// ============================================================

/** Callers match on this exact string (mmr-admin/gas_webhook_auth.py). */
const WEBHOOK_UNAUTHORIZED = 'unauthorized';

/** Digest comparison, so timing does not reveal how much of a guess was right. */
function secretsMatch_(given: string, expected: string): boolean {
  const digest = (s: string) =>
    Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8);
  const a = digest(given);
  const b = digest(expected);
  let diff = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

/**
 * True when the request may proceed. Removes `secret` from the payload either
 * way, so no handler can log it or write it to a sheet.
 */
function isWebhookRequestAllowed_(payload: any): boolean {
  const given = typeof payload.secret === 'string' ? payload.secret.trim() : '';
  delete payload.secret;

  const props = PropertiesService.getScriptProperties();
  const expected = (props.getProperty('WEBHOOK_SECRET') || '').trim();
  const reportOnly =
    (props.getProperty('WEBHOOK_SECRET_MODE') || '').trim().toLowerCase() === 'report';

  let problem = '';
  if (!expected) problem = 'WEBHOOK_SECRET is not set in Script Properties';
  else if (!given) problem = 'no secret sent';
  else if (!secretsMatch_(given, expected)) problem = 'wrong secret';

  // JSON.stringify + slice: `action` is untrusted until the check passes.
  const action = (JSON.stringify(payload.action) || 'none').slice(0, 60);
  if (!problem) {
    if (reportOnly) console.log(`[webhook-auth] OK action=${action}`);
    return true;
  }
  console.warn(`[webhook-auth] ${reportOnly ? 'WOULD REJECT' : 'REJECTED'} action=${action}: ${problem}`);
  return reportOnly;
}

// ── globalThis exports for test environment ──────────────────
(globalThis as any).WEBHOOK_UNAUTHORIZED      = WEBHOOK_UNAUTHORIZED;
(globalThis as any).isWebhookRequestAllowed_ = isWebhookRequestAllowed_;
