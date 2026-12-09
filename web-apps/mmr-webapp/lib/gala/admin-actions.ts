// ============================================================
// lib/gala/admin-actions.ts — admin actions that reach Stripe or send mail
//
//   hardCloseRegistration  status 'closed' + every unpaid order → 'expired'
//   sendPayReminders       "please pay to confirm" to every payable draft
//   cancelPendingOrder     one unpaid order → 'expired' (admin "Cancel")
//
// Callers MUST have passed requireAdmin().
// ============================================================

import { getStripe } from '@/lib/stripe'
import { sendEmail } from '@/lib/email/client'
import { galaPayReminderEmailHtml } from '@/lib/email/templates'
import { EMAIL_TYPES } from '@/lib/email/registry'
import {
  GalaError, addOrderToken, canPayOrder, expireOrders, getAttendees, getOrder, isRegistrationOpen, markReminded,
  ordersToRemind, paidAttendeeRows, setEventStatus, unpaidOrdersForHardClose, type GalaEventRow,
} from '@/lib/db/gala'
import { galaPageUrl } from './notify'

/** Don't re-remind the same order within this window unless the admin forces it. */
export const REMINDER_COOLDOWN_HOURS = 12
/** Per click — keeps one request well inside the hosting timeout; click again for the rest. */
export const REMINDERS_PER_RUN = 60

export interface HardCloseResult {
  expired: number
  /** checkouts whose payment completed at Stripe as we closed — the webhook will book them */
  paymentInFlight: string[]
}

/**
 * HARD close. Order matters:
 *   1. status → 'closed' first, so no new checkout can start meanwhile
 *   2. ask Stripe to expire every open payment page, so none can be paid
 *   3. mark the unpaid orders 'expired'
 * A session Stripe reports as already complete is left alone: that money is
 * real and the webhook will book it as paid.
 */
export async function hardCloseRegistration(ev: GalaEventRow): Promise<HardCloseResult> {
  await setEventStatus(ev, 'closed')
  const unpaid = await unpaidOrdersForHardClose(ev)
  const toExpire: string[] = []
  const paymentInFlight: string[] = []

  for (const o of unpaid) {
    if (o.status === 'checkout' && o.sessionId && await closeStripeSession(o.sessionId) === 'complete') {
      paymentInFlight.push(o.orderId); continue
    }
    toExpire.push(o.orderId)
  }
  return { expired: await expireOrders(toExpire), paymentInFlight }
}

/**
 * Cancel the Stripe payment page so nothing more can be paid on it.
 * 'complete' = the payer already finished: leave the order alone, the webhook
 * will book it. Already expired (or unknown) at Stripe counts as closed.
 */
async function closeStripeSession(sessionId: string): Promise<'closed' | 'complete'> {
  try {
    await getStripe().checkout.sessions.expire(sessionId)
  } catch {
    const s = await getStripe().checkout.sessions.retrieve(sessionId).catch(() => null)
    if (s?.status === 'complete') return 'complete'
  }
  return 'closed'
}

/**
 * Admin "Cancel" on ONE unpaid order (draft, abandoned/live checkout, or
 * waitlist): its payment page is cancelled at Stripe first, then the order is
 * marked 'expired' — the row is kept for the record, it holds no seat, gets no
 * reminders and can never be paid. stripe_session_id is kept (same reason as
 * a hard close). Paid/cancelled/expired orders are refused.
 */
export async function cancelPendingOrder(ev: GalaEventRow, orderId: string): Promise<void> {
  const o = await getOrder(orderId)
  if (!o || o.eventId !== ev.id) {
    throw new GalaError(404, { en: 'Order not found.', zh: '找不到此订单。' }, 'not_found')
  }
  if (!['draft', 'checkout', 'waitlist'].includes(o.status)) {
    throw new GalaError(409, { en: 'Only unpaid registrations can be cancelled here.', zh: '这里只能取消未付款的报名。' }, 'not_pending')
  }
  if (o.status === 'checkout' && o.stripeSessionId && await closeStripeSession(o.stripeSessionId) === 'complete') {
    throw new GalaError(409, { en: 'This payment just went through at Stripe — it will show as paid in a minute.',
                               zh: '这笔付款刚刚在 Stripe 完成，一分钟后会显示为已付款。' }, 'payment_processing')
  }
  await expireOrders([orderId])
}

export interface ReminderResult {
  sent:      number
  /** reminded within the cooldown window (and not forced) */
  skipped:   number
  failed:    number
  /** still to send — click again */
  remaining: number
}

/**
 * Email every payable unpaid draft: open registration, or a late check-in
 * (created before the soft close). After a HARD close nothing is payable, so
 * nothing is sent. Anonymous registrants get a fresh link token; earlier links
 * keep working.
 */
export async function sendPayReminders(ev: GalaEventRow, opts: { force?: boolean } = {}): Promise<ReminderResult> {
  const now = Date.now()
  const all = (await ordersToRemind(ev)).filter(o => canPayOrder(ev, o))
  const due = all.filter(o =>
    opts.force || !o.remindedAt || now - Date.parse(o.remindedAt) > REMINDER_COOLDOWN_HOURS * 3600_000)
  const batch = due.slice(0, REMINDERS_PER_RUN)
  const closed = !isRegistrationOpen(ev)
  const title = ev.titleZh ? `${ev.titleEn} · ${ev.titleZh}` : ev.titleEn
  let sent = 0
  let failed = 0

  for (const o of batch) {
    try {
      // Tokens live on the ROOT order (top-ups are reached through it).
      const rootId = o.parentOrderId ?? o.orderId
      const token = o.ownerMemberId ? undefined : await addOrderToken(rootId, 'reminder')
      const attendees = await getAttendees(o.orderId)
      await sendEmail({
        to:      o.email,
        subject: `${ev.isTest ? '[TEST] ' : ''}Action needed: pay to confirm your gala registration · 请付款以确认年会报名`,
        html:    galaPayReminderEmailHtml({
          firstName:  o.firstName,
          eventTitle: title,
          eventDate:  ev.eventDate,
          closesAt:   ev.closesAt,
          closed,
          attendees:  attendees.map(a => `${a.firstName} ${a.lastName}`),
          resumeUrl:  galaPageUrl(ev.slug, token),
          testMode:   ev.isTest,
        }),
        emailType: EMAIL_TYPES.gala_pay_reminder,
        memberId:  o.ownerMemberId ?? undefined,
      })
      await markReminded(o.orderId)
      sent++
    } catch (err) {
      console.error(`[gala/admin] reminder for ${o.orderId} failed:`, err)
      failed++
    }
  }
  return { sent, skipped: all.length - due.length, failed, remaining: due.length - batch.length }
}

/** CSV-safe cell: quote, double inner quotes, and defuse spreadsheet formulas. */
export function csvCell(v: unknown): string {
  let s = v == null ? '' : String(v)
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`
  return `"${s.replace(/"/g, '""')}"`
}

export async function paidAttendeesCsv(ev: GalaEventRow): Promise<string> {
  const rows = await paidAttendeeRows(ev)
  const header = ['Last name', 'First name', 'Member ID', 'Price type', 'Price', 'Order', 'Registered by',
                  'Registrant email', 'Guest email', 'WeChat', 'Team', 'Paid at (UTC)']
  const lines = rows.map(r => [
    r.last_name, r.first_name, r.member_id ?? '', r.price_type, Number(r.price).toFixed(2), r.order_id,
    `${r.reg_first} ${r.reg_last}`, r.email, r.guest_email ?? '', r.wechat_id ?? '', r.team ?? '', r.paid_at ?? '',
  ].map(csvCell).join(','))
  // BOM so Excel opens the Chinese names as UTF-8
  return '﻿' + [header.map(csvCell).join(','), ...lines].join('\r\n') + '\r\n'
}
