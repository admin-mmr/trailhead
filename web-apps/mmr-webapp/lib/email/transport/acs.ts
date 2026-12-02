/**
 * ACS transport — Azure Communication Services Email, sending as the verified
 * mmrunners.org domain. Replaces the Apps Script → GmailApp hop.
 *
 * Settings (SWA app settings in prod, Keychain via start-dev.sh locally):
 *   ACS_CONNECTION_STRING  endpoint=https://….communication.azure.com/;accesskey=…
 *   EMAIL_FROM             sender address on the verified domain —
 *                          admin@mmrunners.org (decided 12-02). The display name
 *                          ("Misty Mountain Runners") is set on the sender in
 *                          the Azure portal, not here.
 *   EMAIL_REPLY_TO         optional, defaults to admin@ — replies to a receipt
 *                          must reach a person, not the sending mailbox.
 *
 * Semantics: beginSend() returns once ACS has ACCEPTED the message (HTTP 202).
 * We then poll briefly for the final status so a hard rejection (bad address,
 * suppressed recipient) surfaces as a failure in /admin/emails. If polling
 * outlasts ACS_POLL_TIMEOUT_MS we report success: the message is already
 * queued, and throwing would make sendTracked release its claim and send a
 * DUPLICATE on the next run. The Stripe webhook awaits this, hence the cap.
 *
 * Throttling (HTTP 429) is retried inside the SDK's pipeline, honouring
 * Retry-After — no retry loop here.
 */

import type { EmailClient } from '@azure/communication-email'
import { htmlToText } from '../html-to-text'
import type { DeliveryResult, EmailTransport, OutboundEmail } from './types'

const DEFAULT_REPLY_TO = 'admin@mmrunners.org'
export const ACS_POLL_TIMEOUT_MS = 15_000
const POLL_INTERVAL_MS = 1_000

let cached: { connectionString: string; client: EmailClient } | null = null

/** Lazy, so the SDK is only loaded when ACS is actually selected. */
async function getClient(connectionString: string): Promise<EmailClient> {
  if (cached?.connectionString === connectionString) return cached.client
  const { EmailClient: Client } = await import('@azure/communication-email')
  const client = new Client(connectionString)
  cached = { connectionString, client }
  return client
}

/** Test hook — the client is cached per connection string. */
export function resetAcsClientForTests(): void {
  cached = null
}

function requireSetting(name: string): string {
  const value = process.env[name]?.trim()
  // Fail loudly: a missing setting must show up as a 'failed' row in
  // /admin/emails, not silently fall back to another provider.
  if (!value) throw new Error(`${name} not set — required when EMAIL_TRANSPORT=acs`)
  return value
}

/** The operation id lives in the poller's serialized state until it finishes. */
function operationIdFrom(serialized: string): string | null {
  const match = /operations\/([A-Za-z0-9-]+)/.exec(serialized)
  return match ? match[1] : null
}

function timeoutSignal(ms: number): { signal: AbortSignal; clear: () => void } {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), ms)
  return { signal: controller.signal, clear: () => clearTimeout(timer) }
}

async function send(message: OutboundEmail): Promise<DeliveryResult> {
  const connectionString = requireSetting('ACS_CONNECTION_STRING')
  const senderAddress = requireSetting('EMAIL_FROM')
  const replyTo = process.env.EMAIL_REPLY_TO?.trim() || DEFAULT_REPLY_TO

  const client = await getClient(connectionString)
  const poller = await client.beginSend(
    {
      senderAddress,
      content: {
        subject:   message.subject,
        html:      message.html,
        plainText: message.text || htmlToText(message.html),
      },
      recipients: {
        to: [{ address: message.to }],
        ...(message.cc?.length ? { cc: message.cc.map((address) => ({ address })) } : {}),
      },
      replyTo: [{ address: replyTo }],
      // Club mail, not marketing: no tracking pixels or rewritten links.
      disableUserEngagementTracking: true,
    },
    { updateIntervalInMs: POLL_INTERVAL_MS },
  )

  const { signal, clear } = timeoutSignal(ACS_POLL_TIMEOUT_MS)
  try {
    const result = await poller.pollUntilDone({ abortSignal: signal })
    if (result.status !== 'Succeeded') {
      const reason = result.error?.message ?? result.status
      throw new Error(`ACS email ${result.id} not sent: ${reason}`)
    }
    return { provider: 'acs', messageId: result.id }
  } catch (err) {
    if (signal.aborted) {
      // Accepted and queued, just slow to settle — see the header comment.
      poller.stopPolling()
      return { provider: 'acs', messageId: operationIdFrom(poller.toString()) }
    }
    throw err
  } finally {
    clear()
  }
}

export const acsTransport: EmailTransport = { provider: 'acs', send }
