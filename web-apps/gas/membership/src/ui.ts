// ============================================================
// GAS web app entry point and JSON response helpers
// Depends on: config.ts (WEBAPP_URL)
// ============================================================

/**
 * The member pages are retired: every GET, whatever its parameters, gets the
 * same plain-text notice. Keep this on ContentService. HtmlService pages can
 * call server functions through google.script.run; plain text cannot.
 */
function doGet(_e?: GoogleAppsScript.Events.DoGet): GoogleAppsScript.Content.TextOutput {
  const text = [
    'Misty Mountain Runners: the member portal has moved.',
    `Sign in: ${WEBAPP_URL}/login`,
    `New members, join here: ${WEBAPP_URL}/join`,
    '',
    '岚山跑团：会员系统已迁移至新网站。',
    `会员登录：${WEBAPP_URL}/login`,
    `新会员注册：${WEBAPP_URL}/join`,
  ].join('\n');
  return ContentService.createTextOutput(text).setMimeType(ContentService.MimeType.TEXT);
}


// ---- JSON result helpers (used by dues.ts) ----

function jsonOk<T>(requestId: string, payload: T): string {
  const response: ApiResponseSuccess<T> = { ok: true, requestId, payload };
  return JSON.stringify(response);
}

function jsonError(requestId: string, errorCode: string, errorMessage: string): string {
  const response: ApiResponseError = { ok: false, requestId, errorCode, errorMessage };
  return JSON.stringify(response);
}

// ── globalThis exports for test environment ──────────────────
(globalThis as any).doGet     = doGet;
(globalThis as any).jsonOk    = jsonOk;
(globalThis as any).jsonError = jsonError;
