/**
 * GAS transport — the original path: POST to the Apps Script web app, which
 * sends through GmailApp as admin@. Kept only as the rollback for ACS; delete
 * it (and config.SheetsWebhookUrl's email role) once ACS has run clean.
 */

import { getConfigValue } from '@/lib/db/config'
import type { DeliveryResult, EmailTransport, OutboundEmail } from './types'

// The SWA app settings never had GAS_WEBHOOK_URL, so every webapp email threw
// here and callers that swallow errors (the Stripe webhook) sent nothing —
// found 12-01 when the first live renewal got no confirmation. Fall back to
// the same config row the Flask admin uses (webhook_client.py), so both apps
// send through one Apps Script deployment and there is one place to change it.
async function getGasWebhookUrl(): Promise<string> {
  const fromEnv = process.env.GAS_WEBHOOK_URL?.trim()
  if (fromEnv) return fromEnv
  let fromConfig = ''
  try {
    fromConfig = (await getConfigValue('SheetsWebhookUrl', '')).trim()
  } catch {
    // DB unreachable — fall through to the explicit error below
  }
  if (fromConfig) return fromConfig
  throw new Error('GAS_WEBHOOK_URL not set in environment (and no config.SheetsWebhookUrl)')
}

async function send(message: OutboundEmail): Promise<DeliveryResult> {
  const webhookUrl = await getGasWebhookUrl()

  const payload = {
    action:       'email_send',
    // Checked by doPost (gas/membership/src/webhook_auth.ts). In the body because
    // Apps Script cannot read headers. Must equal its WEBHOOK_SECRET property.
    secret:       process.env.GAS_WEBHOOK_SECRET?.trim() || undefined,
    to:           message.to,
    subject:      message.subject,
    html_content: message.html,
    text_content: message.text || undefined,
    cc:           message.cc?.length ? message.cc.join(',') : undefined,
    email_type:   message.emailType,
    member_id:    message.memberId,
  }

  const response = await fetch(webhookUrl, {
    method:  'POST',
    headers: { 'Content-Type': 'application/json' },
    body:    JSON.stringify(payload),
    signal:  AbortSignal.timeout(30000),
  })

  if (!response.ok) {
    const errorText = await response.text()
    throw new Error(
      `GAS webhook failed: ${response.status} ${response.statusText} - ${errorText}`,
    )
  }
  // Apps Script answers HTTP 200 even when GmailApp.sendEmail threw — the
  // failure is only in the body: {"ok":false,"error":"..."}. Checking the status
  // alone logged those as 'sent' (found 12-08: a member-ID email logged sent,
  // never arrived). A body we can't parse is accepted as before.
  const body = await readJson(response)
  if (body && body.ok === false) {
    throw new Error(`GAS email_send failed: ${String(body.error ?? 'unknown error').slice(0, 500)}`)
  }
  return { provider: 'gas', messageId: typeof body?.email_id === 'string' ? body.email_id : null }
}

async function readJson(response: Response): Promise<Record<string, unknown> | null> {
  try {
    const text = typeof response.text === 'function' ? await response.text() : ''
    const parsed = text ? JSON.parse(text) : null
    return parsed && typeof parsed === 'object' ? parsed as Record<string, unknown> : null
  } catch {
    return null
  }
}

export const gasTransport: EmailTransport = { provider: 'gas', send }
