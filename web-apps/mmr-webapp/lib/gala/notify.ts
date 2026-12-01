// ============================================================
// lib/gala/notify.ts — gala emails. Never throw: a mail failure must not fail
// the webhook (Stripe would retry a banked payment) or a cart save.
// ============================================================

import type { RowDataPacket } from 'mysql2/promise'
import { pool } from '@/lib/db/connection'
import { sendEmail } from '@/lib/email/client'
import { APP_URL } from '@/lib/email/_layout'
import {
  galaConfirmationEmailHtml, galaGuestNoticeEmailHtml, galaResumeLinkEmailHtml,
} from '@/lib/email/templates'
import { EMAIL_TYPES } from '@/lib/email/registry'
import { getAttendees, getOrder, type GalaEventRow, type GalaOrderRow } from '@/lib/db/gala'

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

/**
 * After a paid webhook: confirmation to the registrant, and a short notice to
 * every OTHER club member on the order (looked up by verified MemberID, so we
 * only mail addresses the club already holds — never one typed into the form).
 */
export async function sendGalaPaidEmails(orderId: string, livemode: boolean): Promise<void> {
  try {
    const order = await getOrder(orderId)
    if (!order) return
    const [evRows] = await pool.execute<RowDataPacket[]>(
      `SELECT slug, title_en, title_zh, is_test, DATE_FORMAT(event_date, '%Y-%m-%d') AS event_date
         FROM gala_events WHERE id = ?`, [order.eventId])
    const ev = evRows[0]
    if (!ev) return
    const title = ev.title_zh ? `${ev.title_en} · ${ev.title_zh}` : String(ev.title_en)
    const attendees = await getAttendees(orderId)

    await sendEmail({
      to:        order.email,
      subject:   `${livemode ? '' : '[TEST] '}You’re registered — ${ev.title_en} · 年会报名成功`,
      html:      galaConfirmationEmailHtml({
        firstName:   order.firstName,
        eventTitle:  title,
        eventDate:   String(ev.event_date),
        orderId,
        attendees:   attendees.map(a => ({ name: `${a.firstName} ${a.lastName}`, priceType: a.priceType, price: a.price })),
        ticketTotal: order.ticketTotal ?? 0,
        donation:    order.donation,
        total:       order.total ?? 0,
        // Anonymous registrants come back through the link in their draft email;
        // this confirmation stays tokenless so it is safe to forward.
        manageUrl:   galaPageUrl(String(ev.slug)),
        isTopUp:     order.parentOrderId != null,
        testMode:    !livemode,
      }),
      emailType: EMAIL_TYPES.gala_confirmation,
      memberId:  order.ownerMemberId ?? undefined,
    })

    // A test run must not tell real members they were registered for the gala.
    if (Number(ev.is_test) === 1) return

    const registrantId = attendees.find(a => a.isRegistrant)?.memberId ?? order.ownerMemberId
    const guestIds = attendees.map(a => a.memberId).filter((id): id is string => !!id && id !== registrantId)
    if (!guestIds.length) return

    const [members] = await pool.execute<RowDataPacket[]>(
      `SELECT MemberID, FirstName, Email FROM members
        WHERE MemberID IN (${guestIds.map(() => '?').join(',')}) AND Email IS NOT NULL AND Email <> ''`,
      guestIds)
    for (const m of members) {
      if (String(m.Email).toLowerCase() === order.email.toLowerCase()) continue
      try {
        await sendEmail({
          to:        String(m.Email),
          subject:   `${livemode ? '' : '[TEST] '}You’re on the list — ${ev.title_en} · 您已被报名参加年会`,
          html:      galaGuestNoticeEmailHtml({
            firstName:      String(m.FirstName ?? ''),
            registrantName: `${order.firstName} ${order.lastName}`.trim(),
            eventTitle:     title,
            eventDate:      String(ev.event_date),
          }),
          emailType: EMAIL_TYPES.gala_guest_notice,
          memberId:  String(m.MemberID),
        })
      } catch (err) {
        console.error(`[gala/notify] guest notice to ${m.MemberID} failed:`, err)
      }
    }
  } catch (err) {
    console.error('[gala/notify] paid emails failed:', err)
  }
}
