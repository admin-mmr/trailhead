// ============================================================
// lib/db/gala/change.ts — one edit to a PAID registration: add + remove guests
//
// Decided 12-04. The edit is a top-up order (parent_order_id = root) whose
// attendees are the guests being ADDED; the guests being REMOVED are listed
// in gala_order_removals. It settles as one difference (changeTotals() in
// lib/gala-shared.ts, the single pricing rule):
//   'pay'    → normal checkout for the difference (+ donation), no fee; the
//              webhook (or a test payment) applies the removals when it books
//   'even'   → settleChange(): applied at once, nothing charged
//   'refund' → settleChange(): applied at once, difference − $5 refunded;
//              only while cancellations are allowed (cancel_deadline)
// Removals are always re-read as still-attending rows, so a guest removed
// meanwhile (e.g. by a full cancel) is never credited twice.
// ============================================================

import type { Pool, PoolConnection, RowDataPacket } from 'mysql2/promise'
import { pool } from '@/lib/db/connection'
import { changeTotals, type GalaCancelResult, type GalaCartView } from '@/lib/gala-shared'
import { canCancelNow, canPayOrder, countSeatsTaken, lockGalaEvent } from './event'
import { findRegistration, getAttendees } from './cart-read'
import { repriceAttendees } from './checkout'
import { assertNoDuplicatesInCart, assertNotAlreadyRegistered } from './members'
import { callerTag, writeCancellation, type ActiveRow } from './cancel'
import { GalaError, type GalaCaller, type GalaEventRow } from './types'

type Queryable = Pool | PoolConnection

export interface RemovalRow extends ActiveRow { attendeeId: number; firstName: string; lastName: string }

const ACTIVE_COLUMNS = `a.id, a.order_id, a.position, a.is_registrant, a.price, a.first_name, a.last_name, o.payment_intent_id`

function toRemoval(r: RowDataPacket): RemovalRow {
  return {
    attendeeId: Number(r.id), orderId: String(r.order_id), position: Number(r.position),
    isRegistrant: Number(r.is_registrant) === 1, price: Number(r.price),
    firstName: String(r.first_name), lastName: String(r.last_name),
    name: `${r.first_name} ${r.last_name}`, paymentIntent: r.payment_intent_id ?? null,
  }
}

/**
 * The paid, still-attending GUESTS the caller picked, by (orderId, position).
 * Anything else — the registrant, someone already cancelled, someone on
 * another registration — is refused whole (400 bad_selection).
 */
export async function resolveRemovals(
  rootId: string, keys: { orderId: string; position: number }[], db: Queryable = pool
): Promise<RemovalRow[]> {
  if (!keys.length) return []
  const [rows] = await db.execute<RowDataPacket[]>(
    `SELECT ${ACTIVE_COLUMNS}
       FROM gala_attendees a JOIN gala_orders o ON o.order_id = a.order_id
      WHERE (o.order_id = ? OR o.parent_order_id = ?) AND o.status = 'paid'
        AND a.cancelled_at IS NULL AND a.is_registrant = 0`, [rootId, rootId])
  const all = rows.map(toRemoval)
  const want = new Set(keys.map(k => `${k.orderId}#${k.position}`))
  const hit = all.filter(a => want.has(`${a.orderId}#${a.position}`))
  if (hit.length !== want.size) {
    throw new GalaError(400, {
      en: 'Some of the guests to remove could not be found — please refresh and try again.',
      zh: '部分要删除的来宾未找到，请刷新页面后重试。',
    }, 'bad_selection')
  }
  return hit
}

/** Replace an edit's removal list (inside the save transaction). */
export async function saveRemovals(conn: PoolConnection, orderId: string, attendeeIds: number[]): Promise<void> {
  await conn.execute('DELETE FROM gala_order_removals WHERE order_id = ?', [orderId])
  for (const id of attendeeIds) {
    await conn.execute('INSERT INTO gala_order_removals (order_id, attendee_id) VALUES (?, ?)', [orderId, id])
  }
}

/** An edit's removals that are STILL attending (lock them with forUpdate inside a transaction). */
export async function getRemovals(orderId: string, db: Queryable = pool, forUpdate = false): Promise<RemovalRow[]> {
  const [rows] = await db.execute<RowDataPacket[]>(
    `SELECT ${ACTIVE_COLUMNS}
       FROM gala_order_removals r
       JOIN gala_attendees a ON a.id = r.attendee_id
       JOIN gala_orders o ON o.order_id = a.order_id
      WHERE r.order_id = ? AND a.cancelled_at IS NULL AND o.status = 'paid'
      ORDER BY a.order_id, a.position${forUpdate ? ' FOR UPDATE' : ''}`, [orderId])
  return rows.map(toRemoval)
}

/** Apply an edit's removals once it is paid (webhook / test payment), in the caller's transaction. */
export async function applyPaidRemovals(db: Queryable, orderId: string): Promise<number> {
  const [res] = await db.execute(
    `UPDATE gala_attendees a JOIN gala_order_removals r ON r.attendee_id = a.id
        SET a.cancelled_at = UTC_TIMESTAMP()
      WHERE r.order_id = ? AND a.cancelled_at IS NULL`, [orderId])
  return Number((res as { affectedRows?: number }).affectedRows ?? 0)
}

/** How the caller's open edit would settle right now (no writes). Null when there is no edit. */
export async function planOpenChange(ev: GalaEventRow, caller: GalaCaller) {
  const reg = await findRegistration(ev.id, caller)
  const open = reg.openCart
  if (!open || open.parentOrderId == null) return null
  const added = await repriceAttendees(ev, await getAttendees(open.orderId))
  const removed = await getRemovals(open.orderId)
  return { order: open, added, removed, totals: changeTotals(added, removed, open.donation) }
}

export interface ChangeOutcome extends GalaCancelResult {
  rootOrderId:      string
  orderId:          string
  kind:             'even' | 'refund'
  added:            string[]
  names:            string[]
  creditUsed:       number
  pendingRefundIds: number[]
}

const CLOSED = new GalaError(403, {
  en: 'Refunds are not available for this event right now — keep the change even or add guests.',
  zh: '本活动目前不接受退款——请保持人数不变或追加来宾。',
}, 'cancel_closed')

/**
 * Settle an edit that needs no card payment ('even' or 'refund'), all in one
 * transaction: added guests are booked (paid by the removed tickets' value),
 * removed guests cancelled, refund rows written. Stripe is called afterwards
 * by the route (lib/gala/refunds.ts). A 'pay' edit is refused — it goes
 * through checkout instead.
 */
export async function settleChange(ev: GalaEventRow, caller: GalaCaller, now: Date = new Date()): Promise<ChangeOutcome> {
  const reg = await findRegistration(ev.id, caller)
  const open = reg.openCart
  if (!reg.root || reg.root.status !== 'paid' || !open || open.parentOrderId == null || open.status !== 'draft') {
    throw new GalaError(409, { en: 'There is no saved change to confirm.', zh: '没有可确认的修改。' }, 'no_cart')
  }
  const rootId = reg.root.orderId
  const added = await repriceAttendees(ev, await getAttendees(open.orderId))
  if (!ev.isTest) assertNoDuplicatesInCart(added)

  const conn = await pool.getConnection()
  try {
    await conn.beginTransaction()
    await lockGalaEvent(conn, ev.id)
    await conn.execute('SELECT order_id FROM gala_orders WHERE order_id = ? FOR UPDATE', [rootId])
    const removed = await getRemovals(open.orderId, conn, true)
    const totals = changeTotals(added, removed, open.donation)
    if (totals.kind === 'pay') {
      throw new GalaError(409, { en: 'This change needs a payment.', zh: '此修改需要付款。' }, 'needs_payment')
    }
    if (!removed.length && !added.length) {
      throw new GalaError(400, { en: 'Nothing to change.', zh: '没有需要修改的内容。' }, 'empty_topup')
    }
    if (totals.kind === 'refund' && !canCancelNow(ev, now)) throw CLOSED
    if (added.length && !canPayOrder(ev, open, now)) {
      throw new GalaError(409, { en: 'Registration is closed — guests can no longer be added.', zh: '报名已截止，无法再追加来宾。' }, 'closed')
    }
    if (added.length) {
      if (!ev.isTest) await assertNotAlreadyRegistered(ev.id, added, open.orderId, conn)
      const taken = await countSeatsTaken(conn, ev.id, open.orderId)
      if (taken - removed.length + added.length > ev.capacity) {
        const left = Math.max(0, ev.capacity - taken + removed.length)
        throw new GalaError(409, { en: `Only ${left} seat(s) left.`, zh: `名额不足，仅剩 ${left} 个。` }, 'full')
      }
      for (const a of added) {
        await conn.execute('UPDATE gala_attendees SET price_type = ?, price = ? WHERE order_id = ? AND position = ?',
          [a.priceType, a.price, open.orderId, a.position])
      }
    }
    // The edit itself becomes a paid order carrying the added guests, paid for
    // by credit (no card money: total 0). With no one added it is just a record.
    await conn.execute(
      `UPDATE gala_orders
          SET status = 'paid', paid_at = UTC_TIMESTAMP(), ticket_total = ?, credit_amount = ?, total = 0,
              donation_amount = 0, payment_intent_id = NULL, checkout_expires_at = NULL
        WHERE order_id = ? AND status = 'draft'`,
      [totals.addTotal, totals.creditUsed, open.orderId])
    const written = removed.length
      ? await writeCancellation(conn, ev, rootId, removed, { kind: 'change', requestedBy: callerTag(caller), creditUsed: totals.creditUsed })
      : { pendingRefundIds: [] }
    await conn.commit()

    const status = totals.refund <= 0 ? 'none' : ev.isTest ? 'simulated' : 'pending'
    return {
      rootOrderId: rootId, orderId: open.orderId, kind: totals.kind, all: false,
      people: removed.length, gross: totals.removeTotal - totals.creditUsed, fee: totals.fee, refund: totals.refund,
      status, added: added.map(a => `${a.firstName} ${a.lastName}`), names: removed.map(r => r.name),
      creditUsed: totals.creditUsed,
      pendingRefundIds: written.pendingRefundIds,
    }
  } catch (err) {
    await conn.rollback()
    throw err
  } finally {
    conn.release()
  }
}

/** An edit's removals as the page shows them. */
export async function removalViews(orderId: string, db: Queryable = pool): Promise<GalaCartView['removals']> {
  return (await getRemovals(orderId, db)).map(r => ({
    orderId: r.orderId, position: r.position, firstName: r.firstName, lastName: r.lastName, price: r.price,
  }))
}
