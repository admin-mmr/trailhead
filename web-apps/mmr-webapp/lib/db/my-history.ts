// ============================================================
// lib/db/my-history.ts — "My registrations & payments" (/portal/registrations).
// Everything here is scoped to ONE MemberID passed in by the caller from the
// session — there is no id parameter on the page, so member A never reads B.
// ============================================================

import type { RowDataPacket } from 'mysql2/promise'
import { pool } from '@/lib/db/connection'

export type MyRegistrationStatus = 'registered' | 'cancelled' | 'unpaid' | 'waitlist'

/** One gala-style event registration the member made, or is a guest on. Client-safe shape. */
export interface MyEventRegistration {
  orderId:      string
  slug:         string
  titleEn:      string
  titleZh:      string | null
  /** YYYY-MM-DD, NY calendar date */
  eventDate:    string
  venueName:    string | null
  role:         'registrant' | 'guest'
  status:       MyRegistrationStatus
  /** people still attending (whole group) */
  people:       number
  /** money paid / refunded — registrant only (a guest's view never shows the payer's money) */
  paid:         number | null
  refunded:     number | null
  /** guest: who registered them */
  registeredBy: string | null
  /** the event page is still visible (not hidden as a draft) */
  pageVisible:  boolean
}

export type MyPaymentCategory = 'membership' | 'donation'

export interface MyPayment {
  id:       string
  /** YYYY-MM-DD */
  date:     string
  amount:   number
  type:     string
  category: MyPaymentCategory
  method:   string | null
}

// Orders of one registration = the root + its top-ups.
const GROUP = (alias: string) => `(${alias}.order_id = o.order_id OR ${alias}.parent_order_id = o.order_id)`

/**
 * The member's registrations, newest event first:
 *  - as REGISTRANT: orders they own (any state, drafts included), or a paid /
 *    cancelled registration whose registrant row carries their VERIFIED
 *    MemberID (made while signed out). An unpaid anonymous draft that merely
 *    typed their ID is never shown — same rule as the gala page.
 *  - as GUEST: a registration someone else paid for that lists them by
 *    verified MemberID.
 * Test-run events are excluded.
 */
export async function getMyEventRegistrations(memberId: string): Promise<MyEventRegistration[]> {
  const mine = `(o.owner_member_id = ? OR (o.status IN ('paid','cancelled') AND EXISTS (
                  SELECT 1 FROM gala_attendees ra
                   WHERE ra.order_id = o.order_id AND ra.is_registrant = 1 AND ra.member_id = ?)))`
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT o.order_id, o.status, o.first_name, o.last_name,
            e.slug, e.title_en, e.title_zh, DATE_FORMAT(e.event_date, '%Y-%m-%d') AS event_date,
            e.venue_name, e.status AS event_status,
            ${mine} AS is_mine,
            (SELECT COUNT(*) FROM gala_attendees a JOIN gala_orders x ON x.order_id = a.order_id
              WHERE ${GROUP('x')} AND a.cancelled_at IS NULL AND (x.status = 'paid' OR x.order_id = o.order_id)) AS people,
            (SELECT COALESCE(SUM(x.total), 0) FROM gala_orders x
              WHERE ${GROUP('x')} AND x.paid_at IS NOT NULL) AS paid,
            (SELECT COALESCE(SUM(r.amount), 0) FROM gala_refunds r
              WHERE r.root_order_id = o.order_id AND r.status IN ('succeeded','pending')) AS refunded,
            (SELECT COUNT(*) FROM gala_attendees g JOIN gala_orders gx ON gx.order_id = g.order_id
              WHERE ${GROUP('gx')} AND g.member_id = ? AND g.is_registrant = 0
                AND g.cancelled_at IS NULL AND gx.status = 'paid') AS guest_active
       FROM gala_orders o
       JOIN gala_events e ON e.id = o.event_id
      WHERE o.parent_order_id IS NULL AND e.is_test = 0
        AND (${mine}
             OR (o.status IN ('paid','cancelled') AND EXISTS (
                   SELECT 1 FROM gala_attendees g JOIN gala_orders gx ON gx.order_id = g.order_id
                    WHERE ${GROUP('gx')} AND g.member_id = ? AND g.is_registrant = 0 AND gx.paid_at IS NOT NULL)))
      ORDER BY e.event_date DESC, o.created_at DESC
      LIMIT 50`,
    [memberId, memberId, memberId, memberId, memberId, memberId])
  return rows.map(rowToRegistration)
}

export function rowToRegistration(r: RowDataPacket): MyEventRegistration {
  const registrant = Number(r.is_mine) === 1
  const status: MyRegistrationStatus = registrant
    ? (r.status === 'paid' ? 'registered'
      : r.status === 'cancelled' ? 'cancelled'
      : r.status === 'waitlist' ? 'waitlist' : 'unpaid')
    : (r.status === 'paid' && Number(r.guest_active) > 0 ? 'registered' : 'cancelled')
  return {
    orderId:      String(r.order_id),
    slug:         String(r.slug),
    titleEn:      String(r.title_en),
    titleZh:      r.title_zh ?? null,
    eventDate:    String(r.event_date),
    venueName:    r.venue_name ?? null,
    role:         registrant ? 'registrant' : 'guest',
    status,
    people:       Number(r.people),
    paid:         registrant ? Number(r.paid) : null,
    refunded:     registrant ? Number(r.refunded) : null,
    registeredBy: registrant ? null : `${r.first_name} ${r.last_name}`.trim(),
    pageVisible:  r.event_status !== 'draft',
  }
}

/**
 * Membership fees and donations paid under this MemberID, newest first. Gala
 * tickets are left out (they show as event registrations); Stripe TEST-mode
 * money is excluded like every other report (CLAUDE.md, V035).
 */
export async function getMyPayments(memberId: string): Promise<MyPayment[]> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT PaymentID, DATE_FORMAT(COALESCE(PaymentDate, CreatedAt), '%Y-%m-%d') AS paid_on,
            Amount, PaymentType, PaymentMethod
       FROM payments
      WHERE MemberID = ?
        AND (PaymentType LIKE '%Membership%' OR PaymentType LIKE '%Upgrade%' OR PaymentType = 'Donation')
        AND (PaymentMethod IS NULL OR PaymentMethod <> 'Stripe (TEST)')
      ORDER BY paid_on DESC, CreatedAt DESC
      LIMIT 100`,
    [memberId])
  return rows.map(r => ({
    id:       String(r.PaymentID),
    date:     String(r.paid_on),
    amount:   Number(r.Amount),
    type:     String(r.PaymentType ?? ''),
    category: r.PaymentType === 'Donation' ? 'donation' : 'membership',
    method:   r.PaymentMethod ?? null,
  }))
}
