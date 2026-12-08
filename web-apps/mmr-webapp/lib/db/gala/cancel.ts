// ============================================================
// lib/db/gala/cancel.ts — cancel a paid registration, or remove some guests
//
// ⚠️ DISABLED 12-07 (GALA_REFUNDS_ENABLED = false): no refunds at all — paid
// guests can only be replaced (lib/db/gala/change.ts). Kept for the history rows
// and in case refunds come back. Was: allowed until gala_events.cancel_deadline.
// Tickets are refunded to the card minus a flat $5 (GALA_REFUND_FEE) per
// cancellation; the extra contribution is never refunded.
//
// Order of operations, so money and seats can never disagree silently:
//   1. one DB transaction: lock the root order, mark the attendees cancelled
//      (seats free immediately), write gala_refunds rows as 'pending'
//   2. AFTER commit, lib/gala/refunds.ts asks Stripe for each pending row and
//      records 'succeeded' or 'failed'. A failure is visible in /admin/gala
//      and can be retried; it never re-books the seat.
// Attendee rows are kept (cancelled_at set), never deleted.
// ============================================================

import type { PoolConnection, RowDataPacket } from 'mysql2/promise'
import { pool } from '@/lib/db/connection'
import {
  GALA_REFUNDS_ENABLED, allocateRefund, refundFor, toCents,
  type GalaCancelRequest, type GalaCancelResult, type GalaRefundStatus, type GalaRefundView,
} from '@/lib/gala-shared'
import { canCancelNow } from './event'
import { findRegistration } from './cart-read'
import { GalaError, type GalaCaller, type GalaEventRow } from './types'

export interface CancelOutcome extends GalaCancelResult {
  rootOrderId: string
  /** gala_refunds ids still waiting for Stripe */
  pendingRefundIds: number[]
  /** names of the people cancelled, for the confirmation email */
  names: string[]
  /** one edit that also added guests: their names, and the removed value that paid for them */
  added?: string[]
  creditUsed?: number
}

export interface ActiveRow {
  orderId:      string
  position:     number
  isRegistrant: boolean
  price:        number
  name:         string
  paymentIntent: string | null
}

/** No refunds (decided 12-07): paid registrations can't be cancelled — guests can be replaced instead. */
export const NO_REFUNDS = new GalaError(403, {
  en: 'We don’t issue refunds, so a paid registration can’t be cancelled. You can add guests or replace a guest with someone else.',
  zh: '本活动不接受退款，已付款的报名无法取消。您可以追加来宾，或将来宾更换为他人。',
}, 'no_refunds')

export async function cancelRegistration(
  ev: GalaEventRow, caller: GalaCaller, req: GalaCancelRequest, now: Date = new Date()
): Promise<CancelOutcome> {
  if (!GALA_REFUNDS_ENABLED) throw NO_REFUNDS
  if (!canCancelNow(ev, now)) {
    throw new GalaError(403, { en: 'Cancellations are not available for this event right now.', zh: '本活动目前不接受取消报名。' }, 'cancel_closed')
  }
  const reg = await findRegistration(ev.id, caller)
  if (!reg.root || reg.root.status !== 'paid') {
    throw new GalaError(404, { en: 'No paid registration found.', zh: '找不到已付款的报名。' }, 'not_registered')
  }
  if (reg.openCart?.status === 'checkout') {
    // The route expires it first; a session Stripe reports complete is a payment in flight.
    throw new GalaError(409, { en: 'A payment for added guests is in progress — please finish or cancel it first.', zh: '有一笔追加来宾的付款正在进行，请先完成或取消。' }, 'in_checkout')
  }
  const rootId = reg.root.orderId
  const all = req.all === true
  const requested = all ? [] : req.attendees
  if (!all && !requested.length) {
    throw new GalaError(400, { en: 'Choose who to remove.', zh: '请选择要取消的人。' }, 'nothing_selected')
  }

  const conn = await pool.getConnection()
  try {
    await conn.beginTransaction()
    // Serialise per registration: two cancels at once can't refund the same seat twice.
    await conn.execute('SELECT order_id FROM gala_orders WHERE order_id = ? FOR UPDATE', [rootId])
    const [rows] = await conn.execute<RowDataPacket[]>(
      `SELECT a.order_id, a.position, a.is_registrant, a.price, a.first_name, a.last_name, o.payment_intent_id
         FROM gala_attendees a JOIN gala_orders o ON o.order_id = a.order_id
        WHERE (o.order_id = ? OR o.parent_order_id = ?) AND o.status = 'paid' AND a.cancelled_at IS NULL
        ORDER BY o.created_at, a.position
        FOR UPDATE`, [rootId, rootId])
    const active: ActiveRow[] = rows.map(r => ({
      orderId: String(r.order_id), position: Number(r.position), isRegistrant: Number(r.is_registrant) === 1,
      price: Number(r.price), name: `${r.first_name} ${r.last_name}`, paymentIntent: r.payment_intent_id ?? null,
    }))

    let targets: ActiveRow[]
    if (all) {
      targets = active
    } else {
      const want = new Set(requested.map(x => `${x.orderId}#${x.position}`))
      targets = active.filter(a => !a.isRegistrant && want.has(`${a.orderId}#${a.position}`))
      // Every requested person must be an attending guest on THIS registration
      // — an id from someone else's order (or the registrant) is refused whole.
      if (targets.length !== want.size) {
        throw new GalaError(400, {
          en: 'Some of the selected guests could not be found — please refresh and try again.',
          zh: '部分所选来宾未找到，请刷新页面后重试。',
        }, 'bad_selection')
      }
    }
    if (!targets.length) {
      throw new GalaError(409, { en: 'Nothing left to cancel.', zh: '没有可取消的报名。' }, 'nothing_to_cancel')
    }

    const written = await writeCancellation(conn, ev, rootId, targets, {
      kind: all ? 'cancel_all' : 'remove_guests', requestedBy: callerTag(caller),
    })
    if (all) {
      await conn.execute(
        `UPDATE gala_orders SET status = 'cancelled'
          WHERE (order_id = ? OR parent_order_id = ?) AND status IN ('paid','draft','waitlist')`, [rootId, rootId])
    }
    const pendingRefundIds = written.pendingRefundIds
    await conn.commit()

    const totals = refundFor(targets.reduce((sum, a) => (toCents(sum) + toCents(a.price)) / 100, 0))
    return {
      rootOrderId: rootId, all, people: targets.length, ...totals,
      status: totals.refund <= 0 ? 'none' : ev.isTest ? 'simulated' : 'pending',
      pendingRefundIds, names: targets.map(t => t.name),
    }
  } catch (err) {
    await conn.rollback()
    throw err
  } finally {
    conn.release()
  }
}

export type CancelKind = 'remove_guests' | 'cancel_all' | 'change'

export function callerTag(caller: GalaCaller): string {
  return caller.memberId ? `member:${caller.memberId}` : 'token'
}

/**
 * Inside the caller's transaction: mark `targets` cancelled (frees their
 * seats) and write one gala_refunds row per paid order they were on.
 * `creditUsed` is removed-ticket value that paid for guests added in the same
 * edit — kept back before the $5 fee. Shared by cancelRegistration() and
 * settleChange() so both refund the same way.
 */
export async function writeCancellation(
  conn: PoolConnection, ev: GalaEventRow, rootId: string, targets: ActiveRow[],
  opts: { kind: CancelKind; requestedBy: string; creditUsed?: number }
): Promise<{ pendingRefundIds: number[] }> {
  for (const a of targets) {
    await conn.execute(
      'UPDATE gala_attendees SET cancelled_at = UTC_TIMESTAMP() WHERE order_id = ? AND position = ? AND cancelled_at IS NULL',
      [a.orderId, a.position])
  }
  // One refund row per paid order (each is its own card payment).
  const byOrder = new Map<string, { gross: number; people: number; intent: string | null }>()
  for (const a of targets) {
    const g = byOrder.get(a.orderId) ?? { gross: 0, people: 0, intent: a.paymentIntent }
    g.gross = (toCents(g.gross) + toCents(a.price)) / 100
    g.people += 1
    byOrder.set(a.orderId, g)
  }
  const split = allocateRefund(Array.from(byOrder, ([orderId, g]) => ({ orderId, gross: g.gross })), opts.creditUsed ?? 0)
  // One timestamp for the whole cancellation, so its rows group back together.
  const [nowRows] = await conn.execute<RowDataPacket[]>(`SELECT DATE_FORMAT(UTC_TIMESTAMP(), '%Y-%m-%d %H:%i:%s') AS at`)
  const at = String(nowRows[0].at)
  const pendingRefundIds: number[] = []
  for (const s of split) {
    // An even swap moves no money: nothing to record as a refund.
    if (opts.kind === 'change' && s.amount <= 0 && s.fee <= 0) continue
    const g = byOrder.get(s.orderId)!
    const status: GalaRefundStatus = s.amount <= 0 ? 'none' : ev.isTest ? 'simulated' : 'pending'
    const [res] = await conn.execute(
      `INSERT INTO gala_refunds
         (event_id, root_order_id, order_id, payment_intent_id, kind, people, gross, fee, amount, status, requested_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [ev.id, rootId, s.orderId, g.intent, opts.kind, g.people, s.gross, s.fee, s.amount, status, opts.requestedBy, at])
    if (status === 'pending') pendingRefundIds.push(Number((res as { insertId: number }).insertId))
  }
  return { pendingRefundIds }
}

export interface RefundRow {
  id:              number
  eventId:         number
  rootOrderId:     string
  orderId:         string
  paymentIntentId: string | null
  kind:            'remove_guests' | 'cancel_all'
  people:          number
  gross:           number
  fee:             number
  amount:          number
  status:          GalaRefundStatus
  stripeRefundId:  string | null
  error:           string | null
  requestedBy:     string
  createdAt:       string
}

const REFUND_COLUMNS = `id, event_id, root_order_id, order_id, payment_intent_id, kind, people, gross, fee, amount,
  status, stripe_refund_id, error, requested_by, DATE_FORMAT(created_at, '%Y-%m-%dT%H:%i:%sZ') AS created_at`

function rowToRefund(r: RowDataPacket): RefundRow {
  return {
    id: Number(r.id), eventId: Number(r.event_id), rootOrderId: String(r.root_order_id), orderId: String(r.order_id),
    paymentIntentId: r.payment_intent_id ?? null, kind: r.kind, people: Number(r.people),
    gross: Number(r.gross), fee: Number(r.fee), amount: Number(r.amount), status: r.status,
    stripeRefundId: r.stripe_refund_id ?? null, error: r.error ?? null,
    requestedBy: String(r.requested_by), createdAt: String(r.created_at),
  }
}

export async function getRefund(id: number): Promise<RefundRow | null> {
  const [rows] = await pool.execute<RowDataPacket[]>(`SELECT ${REFUND_COLUMNS} FROM gala_refunds WHERE id = ?`, [id])
  return rows[0] ? rowToRefund(rows[0]) : null
}

export async function listRefunds(eventId: number): Promise<RefundRow[]> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT ${REFUND_COLUMNS} FROM gala_refunds WHERE event_id = ? ORDER BY id DESC`, [eventId])
  return rows.map(rowToRefund)
}

/** Refunds on one registration, newest first, for the registrant's page. */
export async function refundsForRegistration(rootOrderId: string): Promise<GalaRefundView[]> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT DATE_FORMAT(MIN(created_at), '%Y-%m-%dT%H:%i:%sZ') AS created_at, SUM(people) AS people,
            SUM(amount) AS amount,
            CASE WHEN SUM(status = 'failed') > 0 THEN 'failed'
                 WHEN SUM(status = 'pending') > 0 THEN 'pending'
                 WHEN SUM(status = 'simulated') > 0 THEN 'simulated'
                 WHEN SUM(status = 'succeeded') > 0 THEN 'succeeded' ELSE 'none' END AS status
       FROM gala_refunds WHERE root_order_id = ?
      GROUP BY created_at ORDER BY created_at DESC`, [rootOrderId])
  return rows.map(r => ({ createdAt: String(r.created_at), people: Number(r.people), amount: Number(r.amount), status: r.status }))
}

export async function markRefund(
  id: number, patch: { status: GalaRefundStatus; stripeRefundId?: string | null; error?: string | null }
): Promise<void> {
  await pool.execute(
    'UPDATE gala_refunds SET status = ?, stripe_refund_id = COALESCE(?, stripe_refund_id), error = ? WHERE id = ?',
    [patch.status, patch.stripeRefundId ?? null, patch.error ? patch.error.slice(0, 500) : null, id])
}

/** Admin retry: only a failed row may go back to pending (returns false otherwise). */
export async function reclaimFailedRefund(id: number): Promise<boolean> {
  const [res] = await pool.execute(
    `UPDATE gala_refunds SET status = 'pending', error = NULL WHERE id = ? AND status = 'failed'`, [id])
  return Number((res as { affectedRows?: number }).affectedRows ?? 0) === 1
}
