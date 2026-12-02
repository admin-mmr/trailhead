/**
 * Email client for MMR webapp — templates + logging. Who actually delivers the
 * mail (Apps Script or Azure Communication Services) is ./transport's job.
 */

import {
  welcomeEmailHtml,
  applicationReceivedEmailHtml,
  paymentConfirmationEmailHtml,
  renewalReminderEmailHtml,
  paymentRejectedEmailHtml,
  paymentExpiredEmailHtml,
  expirationRepairedEmailHtml,
  autoMatchConfirmationEmailHtml,
  passwordResetEmailHtml,
  renewalConfirmationEmailHtml,
  type RenewalConfirmationParams,
} from './templates'
import { getTransport, type DeliveryResult } from './transport'
import { logNotification } from '@/lib/db/notifications'
import { formatLongDate } from '@/lib/date'

/**
 * The address that gets a copy of member-facing membership and payment mail, so
 * the club has a record of what was sent. Opt-in per call — see sendEmail.
 */
export const ADMIN_CC = 'admin@mmrunners.org'

interface SendEmailParams {
  to: string
  subject: string
  html: string
  text?: string
  cc?: string | string[]
  emailType?: string
  memberId?: string
  /**
   * Set ONLY by sendTracked, which writes its own (deduped) notification_log
   * row. Every other send is logged here, so "what did member X receive?" has
   * one answer: /admin/emails.
   */
  skipLog?: boolean
}

/**
 * Send one email through the configured transport (EMAIL_TRANSPORT — see
 * ./transport) and log it to notification_log, sent or failed.
 *
 * CC is opt-in. It used to fall back to ADMIN_CC for every email, which put
 * password-reset mail — a live, unexpired token link — in the admin inbox,
 * and sent the admin a duplicate of every admin-list notification. Callers
 * that want the club copy pass it explicitly; the helpers below all do.
 */
export async function sendEmail({
  to,
  subject,
  html,
  text,
  cc,
  emailType,
  memberId,
  skipLog,
}: SendEmailParams): Promise<DeliveryResult> {
  let result: DeliveryResult
  let provider: string | null = null
  try {
    const transport = getTransport()
    provider = transport.provider
    result = await transport.send({
      to,
      subject,
      html,
      text,
      cc: cc ? (Array.isArray(cc) ? cc : cc.split(',').map((a) => a.trim()).filter(Boolean)) : undefined,
      emailType,
      memberId,
    })
  } catch (err) {
    if (!skipLog) {
      await logNotification({
        memberId:  memberId ?? null,
        emailType: emailType ?? 'other',
        recipient: to,
        subject,
        status:    'failed',
        error:     err instanceof Error ? err.message : String(err),
        provider,
      })
    }
    throw err
  }
  if (!skipLog) {
    // Subject + metadata only — never the body (password-reset links live there).
    await logNotification({
      memberId:          memberId ?? null,
      emailType:         emailType ?? 'other',
      recipient:         to,
      subject,
      status:            'sent',
      provider:          result.provider,
      providerMessageId: result.messageId,
    })
  }
  return result
}

// ── Welcome / membership activated ────────────────────────────────────────────

export async function sendMemberWelcomeEmail(params: {
  to:         string
  firstName:  string
  memberId:   string
  expiresAt:  string
  planLabel?: string
  // Stripe fulfillment extras — see welcomeEmailHtml
  payment?: {
    amount:        number
    paymentMethod: string
    referenceId:   string
    paidOn:        string
  }
  setPasswordUrl?: string
  testMode?:       boolean
}): Promise<void> {
  const planLabel = params.planLabel ?? 'Individual Membership'
  await sendEmail({
    to:         params.to,
    cc:         ADMIN_CC,
    subject:    `${params.testMode ? '[TEST] ' : ''}Welcome to Misty Mountain Runners! 🎉 Your Member ID: ${params.memberId}`,
    html:       welcomeEmailHtml({ ...params, planLabel }),
    emailType:  'welcome',
    memberId:   params.memberId,
  })
}

// ── Payment confirmation / receipt ───────────────────────────────────────────

export async function sendPaymentConfirmationEmail(params: {
  to:            string
  firstName:     string
  amount:        number
  paymentMethod: string
  referenceId:   string
  description:   string
  paidOn:        string
  expiresAt?:    string
  memberId?:     string
  testMode?:     boolean
}): Promise<void> {
  const isDonation = params.description.toLowerCase().includes('donation')
  await sendEmail({
    to:        params.to,
    cc:        ADMIN_CC,
    subject:   `${params.testMode ? '[TEST] ' : ''}${isDonation
      ? 'Thank you for your donation to Misty Mountain Runners'
      : `MMR payment received — $${params.amount.toFixed(2)}`}`,
    html:      paymentConfirmationEmailHtml(params),
    emailType: isDonation ? 'donation_receipt' : 'payment_confirmation',
    memberId:  params.memberId,
  })
}

// ── Renewal confirmed (existing member) ──────────────────────────────────────

export async function sendRenewalConfirmationEmail(
  params: RenewalConfirmationParams & { to: string },
): Promise<void> {
  const { to, ...rest } = params
  await sendEmail({
    to,
    cc:        ADMIN_CC,
    subject:   `${params.testMode ? '[TEST] ' : ''}You're renewed! 续费成功 — `
             + `valid until ${formatLongDate(params.newExpiresAt) || params.newExpiresAt}`,
    html:      renewalConfirmationEmailHtml(rest),
    emailType: 'renewal_confirmation',
    memberId:  params.memberId,
  })
}

// ── Payment application received ─────────────────────────────────────────────

export async function sendApplicationReceivedEmail(params: {
  to:            string
  firstName:     string
  planLabel:     string
  amount:        number
  paymentMethod: string
  referenceId:   string
}): Promise<void> {
  await sendEmail({
    to:        params.to,
    cc:        ADMIN_CC,
    subject:   `MMR Membership Application Received — Ref ${params.referenceId}`,
    html:      applicationReceivedEmailHtml(params),
    emailType: 'application_received',
  })
}

// ── Payment rejected ──────────────────────────────────────────────────────────

export async function sendPaymentRejectedEmail(params: {
  to:            string
  firstName:     string
  planLabel:     string
  amount:        number
  referenceId:   string
  reason?:       string
}): Promise<void> {
  await sendEmail({
    to:        params.to,
    cc:        ADMIN_CC,
    subject:   `MMR Payment Could Not Be Verified — Ref ${params.referenceId}`,
    html:      paymentRejectedEmailHtml(params),
    emailType: 'payment_rejected',
  })
}

// ── Payment expired ───────────────────────────────────────────────────────────

export async function sendPaymentExpiredEmail(params: {
  to:          string
  firstName:   string
  referenceId: string
  expiresAt:   string
}): Promise<void> {
  await sendEmail({
    to:        params.to,
    cc:        ADMIN_CC,
    subject:   `⏰ Your MMR payment submission has expired — Ref ${params.referenceId}`,
    html:      paymentExpiredEmailHtml(params),
    emailType: 'payment_expired',
  })
}

// ── Expiration repaired ───────────────────────────────────────────────────────

export async function sendExpirationRepairedEmail(params: {
  to:        string
  firstName: string
  memberId:  string
  expiresAt: string
  planLabel: string
}): Promise<void> {
  await sendEmail({
    to:        params.to,
    cc:        ADMIN_CC,
    subject:   `Your MMR membership record has been updated`,
    html:      expirationRepairedEmailHtml(params),
    emailType: 'expiration_repaired',
    memberId:  params.memberId,
  })
}

// ── Auto-match confirmation ───────────────────────────────────────────────────

export async function sendAutoMatchConfirmationEmail(params: {
  to:            string
  firstName:     string
  memberId:      string
  paymentIntent: string
  expiresAt:     string
  amount:        number
}): Promise<void> {
  await sendEmail({
    to:        params.to,
    cc:        ADMIN_CC,
    subject:   `✅ Your MMR payment has been matched — Membership activated`,
    html:      autoMatchConfirmationEmailHtml(params),
    emailType: 'auto_match_confirmation',
    memberId:  params.memberId,
  })
}
