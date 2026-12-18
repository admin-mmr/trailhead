// ============================================================
// lib/db/gala/admin.ts — admin reads/writes for /admin/gala
//
// Callers MUST have passed requireAdmin(). Nothing here re-checks.
// ============================================================

import type { RowDataPacket } from 'mysql2/promise'
import { pool } from '@/lib/db/connection'
import type { GalaOrderStatus, PriceType } from '@/lib/gala-shared'
import { isoToMysqlUtc } from '@/lib/gala-time'
import { countSeatsTaken, rowToEvent, EVENT_COLUMNS } from './event'
import { orderColumns, rowToOrder } from './cart-read'
import { GalaError, type GalaEventRow, type GalaOrderRow } from './types'
import { paidElsewhereSql } from './paid-elsewhere'

/** Any event by slug, drafts included (admins can see hidden test events). */
export async function getGalaEventForAdmin(slug: string): Promise<GalaEventRow> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT ${EVENT_COLUMNS} FROM gala_events WHERE slug = ? LIMIT 1`, [slug])
  if (!rows[0]) throw new GalaError(404, { en: 'Event not found', zh: '找不到此活动。' })
  return rowToEvent(rows[0])
}

export interface GalaStats {
  seatsTaken:      number
  paidOrders:      number
  paidPeople:      number
  paidMembers:     number
  paidNonmembers:  number
  /** youth tickets (5–17) */
  paidYouth:       number
  ticketRevenue:   number
  donations:       number
  /** ticket money given back (incl. refunds still being sent), and the $5 fees kept */
  refunded:        number
  refundFees:      number
  /** refunds Stripe refused — retry from the refunds list */
  refundsFailed:   number
  /** unpaid, by status — orders and people. 'paidElsewhere' = abandoned carts of
   *  people who already paid on another order (not counted as draft/checkout). */
  pending:         Record<'draft' | 'checkout' | 'waitlist' | 'expired' | 'paidElsewhere', { orders: number; people: number }>
}

export async function getGalaStats(ev: GalaEventRow): Promise<GalaStats> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT CASE WHEN o.status IN ('draft','checkout') AND ${paidElsewhereSql('o')} IS NOT NULL
                 THEN 'paid_elsewhere' ELSE o.status END AS bucket,
            COUNT(DISTINCT o.order_id)                       AS orders,
            SUM(a.id IS NOT NULL AND a.cancelled_at IS NULL) AS people,
            SUM(a.price_type = 'member' AND a.cancelled_at IS NULL)    AS members,
            SUM(a.price_type = 'nonmember' AND a.cancelled_at IS NULL) AS nonmembers,
            SUM(a.price_type = 'youth' AND a.cancelled_at IS NULL)     AS youth
       FROM gala_orders o LEFT JOIN gala_attendees a ON a.order_id = o.order_id
      WHERE o.event_id = ?
      GROUP BY bucket`, [ev.id])
  const [money] = await pool.execute<RowDataPacket[]>(
    `SELECT COALESCE(SUM(ticket_total - credit_amount), 0) AS tickets, COALESCE(SUM(donation_amount), 0) AS donations
       FROM gala_orders WHERE event_id = ? AND status IN ('paid','cancelled') AND paid_at IS NOT NULL`, [ev.id])
  const [refunds] = await pool.execute<RowDataPacket[]>(
    `SELECT COALESCE(SUM(amount), 0) AS refunded, COALESCE(SUM(fee), 0) AS fees, SUM(status = 'failed') AS failed
       FROM gala_refunds WHERE event_id = ?`, [ev.id])

  const by = new Map(rows.map(r => [String(r.bucket), r]))
  const n = (s: string, k: string) => Number(by.get(s)?.[k] ?? 0)
  const pend = (s: string) => ({ orders: n(s, 'orders'), people: n(s, 'people') })
  return {
    seatsTaken:     await countSeatsTaken(pool, ev.id),
    paidOrders:     n('paid', 'orders'),
    paidPeople:     n('paid', 'people'),
    paidMembers:    n('paid', 'members'),
    paidNonmembers: n('paid', 'nonmembers'),
    paidYouth:      n('paid', 'youth'),
    ticketRevenue:  Number(money[0]?.tickets ?? 0),
    donations:      Number(money[0]?.donations ?? 0),
    refunded:       Number(refunds[0]?.refunded ?? 0),
    refundFees:     Number(refunds[0]?.fees ?? 0),
    refundsFailed:  Number(refunds[0]?.failed ?? 0),
    pending:        { draft: pend('draft'), checkout: pend('checkout'), waitlist: pend('waitlist'), expired: pend('expired'),
                      paidElsewhere: pend('paid_elsewhere') },
  }
}

export interface AdminOrder {
  orderId:       string
  status:        GalaOrderStatus
  /** a 'checkout' whose seat hold has lapsed (payment page abandoned) */
  holdLapsed:    boolean
  /** unpaid, but this person already paid on this other order (abandoned first attempt) */
  paidElsewhere: string | null
  isTopUp:       boolean
  parentOrderId: string | null
  firstName:     string
  lastName:      string
  email:         string
  wechatId:      string | null
  team:          string | null
  ownerMemberId: string | null
  donation:      number
  total:         number | null
  createdAt:     string
  paidAt:        string | null
  remindedAt:    string | null
  attendees:     { firstName: string; lastName: string; email: string | null; memberId: string | null; priceType: PriceType; price: number; cancelled: boolean }[]
}

export async function listGalaOrders(ev: GalaEventRow): Promise<AdminOrder[]> {
  const [orders] = await pool.execute<RowDataPacket[]>(
    `SELECT ${orderColumns('o')},
            DATE_FORMAT(o.pay_reminder_sent_at, '%Y-%m-%dT%H:%i:%sZ') AS reminded_at,
            (o.status = 'checkout' AND (o.checkout_expires_at IS NULL OR o.checkout_expires_at <= UTC_TIMESTAMP())) AS hold_lapsed,
            CASE WHEN o.status IN ('draft','checkout') THEN ${paidElsewhereSql('o')} END AS paid_elsewhere
       FROM gala_orders o WHERE o.event_id = ? ORDER BY o.created_at DESC`, [ev.id])
  const [people] = await pool.execute<RowDataPacket[]>(
    `SELECT a.order_id, a.first_name, a.last_name, a.email, a.member_id, a.price_type, a.price,
            a.cancelled_at IS NOT NULL AS cancelled
       FROM gala_attendees a JOIN gala_orders o ON o.order_id = a.order_id
      WHERE o.event_id = ? ORDER BY a.order_id, a.position`, [ev.id])

  const byOrder = new Map<string, AdminOrder['attendees']>()
  for (const p of people) {
    const list = byOrder.get(p.order_id) ?? []
    list.push({ firstName: p.first_name, lastName: p.last_name, email: p.email ?? null, memberId: p.member_id ?? null,
                priceType: p.price_type, price: Number(p.price), cancelled: Number(p.cancelled) === 1 })
    byOrder.set(p.order_id, list)
  }
  return orders.map(r => {
    const o: GalaOrderRow = rowToOrder(r)
    return {
      orderId: o.orderId, status: o.status, holdLapsed: Number(r.hold_lapsed) === 1,
      paidElsewhere: r.paid_elsewhere ?? null,
      isTopUp: o.parentOrderId != null, parentOrderId: o.parentOrderId,
      firstName: o.firstName, lastName: o.lastName, email: o.email, wechatId: o.wechatId, team: o.team,
      ownerMemberId: o.ownerMemberId, donation: o.donation, total: o.total,
      createdAt: o.createdAt, paidAt: o.paidAt, remindedAt: r.reminded_at ?? null,
      attendees: byOrder.get(o.orderId) ?? [],
    }
  })
}

export async function listGalaFeedback(ev: GalaEventRow) {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT id, order_id, name, message, DATE_FORMAT(created_at, '%Y-%m-%dT%H:%i:%sZ') AS created_at
       FROM gala_feedback WHERE event_id = ? ORDER BY id DESC`, [ev.id])
  return rows.map(r => ({
    id: Number(r.id), orderId: r.order_id ?? null, name: r.name ?? null,
    message: String(r.message), createdAt: String(r.created_at),
  }))
}

/**
 * Soft-close time, capacity, and status for open/hidden. Hard close is NOT
 * done here — it must also expire Stripe sessions (lib/gala/admin-actions.ts).
 */
export async function updateGalaSettings(
  ev: GalaEventRow,
  patch: { closesAt?: string; capacity?: number; status?: 'open' | 'draft'; cancelDeadline?: string | null }
): Promise<void> {
  if (patch.capacity !== undefined) {
    const taken = await countSeatsTaken(pool, ev.id)
    if (patch.capacity < taken) {
      throw new GalaError(400, {
        en: `Capacity can't be below the ${taken} seats already taken.`,
        zh: `名额不能少于已占用的 ${taken} 个。`,
      }, 'capacity_too_low')
    }
  }
  const sets: string[] = []
  const vals: (string | number | null)[] = []
  if (patch.closesAt !== undefined) { sets.push('registration_closes_at = ?'); vals.push(isoToMysqlUtc(patch.closesAt)) }
  if (patch.capacity !== undefined) { sets.push('capacity = ?'); vals.push(patch.capacity) }
  if (patch.status !== undefined)   { sets.push('status = ?'); vals.push(patch.status) }
  if (patch.cancelDeadline !== undefined) {
    sets.push('cancel_deadline = ?')
    vals.push(patch.cancelDeadline === null ? null : isoToMysqlUtc(patch.cancelDeadline))
  }
  if (!sets.length) return
  await pool.execute(`UPDATE gala_events SET ${sets.join(', ')} WHERE id = ?`, [...vals, ev.id])
}

/** Soft close now: registration_closes_at = now. Drafts created before it may still pay. */
export async function softCloseNow(ev: GalaEventRow): Promise<void> {
  await pool.execute(
    `UPDATE gala_events SET registration_closes_at = LEAST(registration_closes_at, UTC_TIMESTAMP()) WHERE id = ?`,
    [ev.id])
}

/** Unpaid orders a hard close must deal with: live checkouts (Stripe) and the rest. */
export async function unpaidOrdersForHardClose(ev: GalaEventRow): Promise<{ orderId: string; status: string; sessionId: string | null }[]> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT order_id, status, stripe_session_id FROM gala_orders
      WHERE event_id = ? AND status IN ('draft','checkout','waitlist')`, [ev.id])
  return rows.map(r => ({ orderId: String(r.order_id), status: String(r.status), sessionId: r.stripe_session_id ?? null }))
}

export async function setEventStatus(ev: GalaEventRow, status: 'open' | 'closed' | 'draft'): Promise<void> {
  await pool.execute('UPDATE gala_events SET status = ? WHERE id = ?', [status, ev.id])
}

/**
 * Mark unpaid orders expired. stripe_session_id is KEPT, so in the rare case a
 * payment completed in the instant before its session was expired, the
 * webhook can still find and book it (money taken must always be recorded).
 */
export async function expireOrders(orderIds: string[]): Promise<number> {
  if (!orderIds.length) return 0
  const [res] = await pool.execute(
    `UPDATE gala_orders SET status = 'expired', expired_at = UTC_TIMESTAMP(), checkout_expires_at = NULL
      WHERE order_id IN (${orderIds.map(() => '?').join(',')}) AND status IN ('draft','checkout','waitlist')`,
    orderIds)
  return Number((res as { affectedRows?: number }).affectedRows ?? 0)
}

/** Unpaid drafts worth reminding: has an email, at least one attendee, and the
 *  person has NOT already paid on another order (see paid-elsewhere.ts). */
export async function ordersToRemind(ev: GalaEventRow): Promise<(GalaOrderRow & { remindedAt: string | null })[]> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT ${orderColumns('o')},
            DATE_FORMAT(o.pay_reminder_sent_at, '%Y-%m-%dT%H:%i:%sZ') AS reminded_at
       FROM gala_orders o
      WHERE o.event_id = ? AND o.email <> ''
        AND (o.status = 'draft'
             OR (o.status = 'checkout' AND (o.checkout_expires_at IS NULL OR o.checkout_expires_at <= UTC_TIMESTAMP())))
        AND EXISTS (SELECT 1 FROM gala_attendees a WHERE a.order_id = o.order_id)
        AND ${paidElsewhereSql('o')} IS NULL`, [ev.id])
  return rows.map(r => ({ ...rowToOrder(r), remindedAt: r.reminded_at ?? null }))
}

export async function markReminded(orderId: string): Promise<void> {
  await pool.execute('UPDATE gala_orders SET pay_reminder_sent_at = UTC_TIMESTAMP() WHERE order_id = ?', [orderId])
}

/** Paid attendees, one row each — for the CSV export (name tags, seating, check-in). */
export async function paidAttendeeRows(ev: GalaEventRow) {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT o.order_id, a.position, a.first_name, a.last_name, a.email AS guest_email, a.member_id, a.price_type, a.price,
            o.first_name AS reg_first, o.last_name AS reg_last, o.email, o.wechat_id, o.team,
            DATE_FORMAT(o.paid_at, '%Y-%m-%dT%H:%i:%sZ') AS paid_at
       FROM gala_attendees a JOIN gala_orders o ON o.order_id = a.order_id
      WHERE o.event_id = ? AND o.status = 'paid' AND a.cancelled_at IS NULL
      ORDER BY a.last_name, a.first_name`, [ev.id])
  return rows
}
