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
  return { provider: 'gas', messageId: null }
}

export const gasTransport: EmailTransport = { provider: 'gas', send }
