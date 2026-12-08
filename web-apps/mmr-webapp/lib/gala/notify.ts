// ============================================================
// lib/gala/notify.ts — gala emails. Never throw: a mail failure must not fail
// the webhook (Stripe would retry a banked payment) or a cart save.
// ============================================================

import type { RowDataPacket } from 'mysql2/promise'
import { pool } from '@/lib/db/connection'
import { sendEmail } from '@/lib/email/client'
import { APP_URL } from '@/lib/email/_layout'
import {
  galaAccessLinkEmailHtml, galaCancellationEmailHtml, galaConfirmationEmailHtml, galaResumeLinkEmailHtml,
} from '@/lib/email/templates'
import { EMAIL_TYPES } from '@/lib/email/registry'
import { formatTimeRange } from '@/lib/gala-time'
import { trackException } from '@/lib/telemetry'
import {
  addOrderToken, findRootByEmail, getAttendees, getOrder, type CancelOutcome, type GalaAttendeeRow, type GalaEventRow, type GalaOrderRow,
} from '@/lib/db/gala'

/** One resume-link email per address per this many minutes (anti-spam: the form is public). */
export const RESUME_EMAIL_COOLDOWN_MIN = 10

export function galaPageUrl(slug: string, token?: string): string {
  return `${APP_URL}/gala/${slug}${token ? `?t=${encodeURIComponent(token)}` : ''}`
}

/**
 * Email the "continue your registration" link. Throttled per address so the
 * public form can't be used to mail-bomb someone. Returns whether it was sent.
 */
export async function sendResumeLink(ev: GalaEventRow, order: GalaOrderRow, token: string): Promise<boolean> {
  try {
    const [rows] = await pool.execute<RowDataPacket[]>(
      `SELECT 1 FROM gala_orders
        WHERE email = ? AND resume_email_sent_at > UTC_TIMESTAMP() - INTERVAL ${RESUME_EMAIL_COOLDOWN_MIN} MINUTE
        LIMIT 1`,
      [order.email])
    if (rows.length) return false

    await sendEmail({
      to:        order.email,
      subject:   `${ev.isTest ? '[TEST] ' : ''}Your ${ev.titleEn} registration is saved · 年会报名已保存`,
      html:      galaResumeLinkEmailHtml({
        firstName:  order.firstName,
        eventTitle: ev.titleZh ? `${ev.titleEn} · ${ev.titleZh}` : ev.titleEn,
        resumeUrl:  galaPageUrl(ev.slug, token),
        closesAt:   ev.closesAt,
        testMode:   ev.isTest,
      }),
      emailType: EMAIL_TYPES.gala_resume_link,
    })
    await pool.execute('UPDATE gala_orders SET resume_email_sent_at = UTC_TIMESTAMP() WHERE order_id = ?', [order.orderId])
    return true
  } catch (err) {
    console.error('[gala/notify] resume link failed:', err)
    return false
  }
}

export interface GalaRecipient { to: string; firstName: string; memberId: string | null; guest: boolean }

/**
 * Who gets the confirmation for a paid order: the registrant, then every guest
 * on it — at the email typed on the form, else (members only) the address on
 * file, found by VERIFIED MemberID so a typed ID can't route mail to a stranger.
 * One copy per address. A test run never mails a member's on-file address:
 * that would tell a real member they were registered for the gala.
 */
export function galaRecipients(
  order: Pick<GalaOrderRow, 'email' | 'firstName' | 'ownerMemberId'>,
  attendees: Pick<GalaAttendeeRow, 'isRegistrant' | 'firstName' | 'email' | 'memberId'>[],
  onFile: Map<string, string>,
  isTest: boolean,
): GalaRecipient[] {
  const seen = new Set<string>()
  const out: GalaRecipient[] = []
  const add = (to: string | null | undefined, firstName: string, memberId: string | null, guest: boolean) => {
    const addr = to?.trim()
    if (!addr || seen.has(addr.toLowerCase())) return
    seen.add(addr.toLowerCase())
    out.push({ to: addr, firstName, memberId, guest })
  }
  add(order.email, order.firstName, order.ownerMemberId, false)
  for (const a of attendees) {
    if (a.isRegistrant) continue
    add(a.email || (!isTest && a.memberId ? onFile.get(a.memberId) : null), a.firstName, a.memberId, true)
  }
  return out
}

/** Names of everyone on the registration's PAID orders (root + top-ups), in order. */
async function groupNames(rootOrderId: string): Promise<string[]> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT a.first_name, a.last_name
       FROM gala_attendees a JOIN gala_orders o ON o.order_id = a.order_id
      WHERE (o.order_id = ? OR o.parent_order_id = ?) AND o.status = 'paid' AND a.cancelled_at IS NULL
      ORDER BY o.paid_at, a.position`, [rootOrderId, rootOrderId])
  return rows.map(r => `${r.first_name} ${r.last_name}`)
}

/**
 * After a paid webhook (or a simulated test payment): the full confirmation —
 * names, prices, receipt, order number — to everyone in the group who has an
 * address. Guests' copies say who registered them and carry no manage button.
 */
export async function sendGalaPaidEmails(orderId: string, livemode: boolean): Promise<void> {
  try {
    const order = await getOrder(orderId)
    if (!order) return
    const [evRows] = await pool.execute<RowDataPacket[]>(
      `SELECT slug, title_en, title_zh, is_test, DATE_FORMAT(event_date, '%Y-%m-%d') AS event_date,
              TIME_FORMAT(start_time, '%H:%i') AS start_time, TIME_FORMAT(end_time, '%H:%i') AS end_time,
              venue_name, venue_address
         FROM gala_events WHERE id = ?`, [order.eventId])
    const ev = evRows[0]
    if (!ev) return
    const isTest = Number(ev.is_test) === 1
    const title = ev.title_zh ? `${ev.title_en} · ${ev.title_zh}` : String(ev.title_en)
    const attendees = await getAttendees(orderId)

    const memberIds = attendees.filter(a => !a.isRegistrant && !a.email && a.memberId).map(a => a.memberId!)
    const onFile = new Map<string, string>()
    if (memberIds.length && !isTest) {
      const [members] = await pool.execute<RowDataPacket[]>(
        `SELECT MemberID, Email FROM members
          WHERE MemberID IN (${memberIds.map(() => '?').join(',')}) AND Email IS NOT NULL AND Email <> ''`,
        memberIds)
      for (const m of members) onFile.set(String(m.MemberID), String(m.Email))
    }

    const group = order.parentOrderId ? await groupNames(order.parentOrderId) : undefined
    const registrant = `${order.firstName} ${order.lastName}`.trim()
    // In parallel: the webhook awaits this, and a slow mail relay must not run it into Stripe's timeout.
    await Promise.all(galaRecipients(order, attendees, onFile, isTest).map(async r => {
      try {
        await sendEmail({
          to:        r.to,
          subject:   `${livemode ? '' : '[TEST] '}You’re registered — ${ev.title_en} · 年会报名成功`,
          html:      galaConfirmationEmailHtml({
            firstName:    r.firstName,
            eventTitle:   title,
            eventDate:    String(ev.event_date),
            eventTime:    formatTimeRange(ev.start_time ?? null, ev.end_time ?? null, 'en'),
            venueName:    ev.venue_name ?? null,
            venueAddress: ev.venue_address ?? null,
            orderId,
            attendees:    attendees.map(a => ({ name: `${a.firstName} ${a.lastName}`, priceType: a.priceType, price: a.price })),
            ticketTotal:  order.ticketTotal ?? 0,
            credit:       order.creditAmount,
            donation:     order.donation,
            total:        order.total ?? 0,
            // Anonymous registrants come back through the link in their draft email;
            // this confirmation stays tokenless so it is safe to forward.
            manageUrl:    galaPageUrl(String(ev.slug)),
            isTopUp:      order.parentOrderId != null,
            testMode:     !livemode,
            registeredBy: r.guest ? registrant : undefined,
            groupNames:   group,
          }),
          emailType: r.guest ? EMAIL_TYPES.gala_guest_confirmation : EMAIL_TYPES.gala_confirmation,
          memberId:  r.memberId ?? undefined,
        })
      } catch (err) {
        // One bad address must not stop the rest of the group's emails.
        console.error(`[gala/notify] confirmation to ${r.guest ? 'guest' : 'registrant'} of ${orderId} failed:`, err)
      }
    }))
  } catch (err) {
    console.error('[gala/notify] paid emails failed:', err)
  }
}

/** After a cancellation: tell the registrant who was removed and what is refunded. Never throws. */
export async function sendGalaCancellationEmail(ev: GalaEventRow, c: CancelOutcome): Promise<void> {
  try {
    const order = await getOrder(c.rootOrderId)
    if (!order?.email) return
    await sendEmail({
      to:      order.email,
      subject: `${ev.isTest ? '[TEST] ' : ''}${c.all ? 'Gala registration cancelled' : 'Gala registration updated'} · 年会报名${c.all ? '已取消' : '已更新'}`,
      html:    galaCancellationEmailHtml({
        firstName:  order.firstName,
        eventTitle: ev.titleZh ? `${ev.titleEn} · ${ev.titleZh}` : ev.titleEn,
        orderId:    order.orderId,
        all:        c.all,
        names:      c.names,
        gross:      c.gross,
        fee:        c.fee,
        refund:     c.refund,
        remaining:  c.all ? [] : await groupNames(order.orderId),
        added:      c.added ?? [],
        creditUsed: c.creditUsed ?? 0,
        kept:       c.kept ?? 0,
        manageUrl:  galaPageUrl(ev.slug),
        testMode:   ev.isTest,
      }),
      emailType: EMAIL_TYPES.gala_cancellation,
      memberId:  order.ownerMemberId ?? undefined,
    })
  } catch (err) {
    await trackException(err, { area: 'gala_cancel_email', orderId: c.rootOrderId })
  }
}

/**
 * "Find my registration" (non-members have no login): if `email` is the
 * registrant address of a registration for this event, mint a fresh private
 * link and email it THERE — never to anyone else. Throttled per address like
 * the resume link. The caller must answer the same way whether or not
 * anything was sent, so the form can't reveal who registered. Never throws.
 */
export async function sendAccessLink(ev: GalaEventRow, email: string): Promise<boolean> {
  try {
    const root = await findRootByEmail(ev.id, email)
    if (!root?.email) return false
    const [recent] = await pool.execute<RowDataPacket[]>(
      `SELECT 1 FROM gala_orders
        WHERE email = ? AND resume_email_sent_at > UTC_TIMESTAMP() - INTERVAL ${RESUME_EMAIL_COOLDOWN_MIN} MINUTE
        LIMIT 1`, [root.email])
    if (recent.length) return false
    const token = await addOrderToken(root.orderId, 'resume')
    await sendEmail({
      to:        root.email,
      subject:   `${ev.isTest ? '[TEST] ' : ''}Your link to your ${ev.titleEn} registration · 年会报名链接`,
      html:      galaAccessLinkEmailHtml({
        firstName:  root.firstName,
        eventTitle: ev.titleZh ? `${ev.titleEn} · ${ev.titleZh}` : ev.titleEn,
        url:        galaPageUrl(ev.slug, token),
        paid:       root.status === 'paid',
        testMode:   ev.isTest,
      }),
      emailType: EMAIL_TYPES.gala_access_link,
      memberId:  root.ownerMemberId ?? undefined,
    })
    await pool.execute('UPDATE gala_orders SET resume_email_sent_at = UTC_TIMESTAMP() WHERE order_id = ?', [root.orderId])
    return true
  } catch (err) {
    await trackException(err, { area: 'gala_access_link' })
    return false
  }
}
