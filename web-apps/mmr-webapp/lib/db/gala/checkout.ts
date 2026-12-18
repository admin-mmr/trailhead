// ============================================================
// lib/db/gala/checkout.ts — move a draft into checkout (seat hold) and back
//
// Seats are counted under a row lock on the event, so two people pressing
// "Pay" for the last seats at the same moment are serialised: the second one
// sees the first one's hold and gets 'full'. A hold lasts as long as the
// Stripe session (30 min) plus a minute of slack.
// ============================================================

import type { RowDataPacket } from 'mysql2/promise'
import { pool } from '@/lib/db/connection'
import { cartTotals, changeTotals, eventPrices, priceFor } from '@/lib/gala-shared'
import { canPayOrder, countSeatsTaken, lockGalaEvent } from './event'
import { assertNoDuplicatesInCart, assertNotAlreadyRegistered } from './members'
import { findRegistration, getAttendees, getOrder } from './cart-read'
import { getRemovals } from './change'
import { GalaError, type GalaAttendeeRow, type GalaCaller, type GalaEventRow, type GalaOrderRow } from './types'

/** Minutes a checkout holds its seats. Stripe's minimum session lifetime is 30. */
export const CHECKOUT_HOLD_MINUTES = 31

export interface FrozenCheckout {
  order:     GalaOrderRow
  attendees: GalaAttendeeRow[]
  /** editing a paid registration: removed guests' value that pays part of this order */
  credit:    number
  /** guests this edit removes once paid */
  removedCount: number
}

/** Re-price stored attendees against members' CURRENT status (a membership may have lapsed since saving). */
export async function repriceAttendees(ev: GalaEventRow, attendees: GalaAttendeeRow[]): Promise<GalaAttendeeRow[]> {
  const ids = attendees.map(a => a.memberId).filter(Boolean) as string[]
  const active = new Set<string>()
  if (ids.length) {
    const [rows] = await pool.execute<RowDataPacket[]>(
      `SELECT MemberID FROM members
        WHERE MemberID IN (${ids.map(() => '?').join(',')}) AND Status IN ('active','lifetime')`, ids)
    rows.forEach(r => active.add(String(r.MemberID).toUpperCase()))
  }
  const prices = eventPrices(ev)
  // A youth ticket stays youth (the age group is stored as the price type).
  return attendees.map(a => ({
    ...a,
    ...priceFor(a.memberId && active.has(a.memberId.toUpperCase()) ? 'member' : 'nonmember', prices,
                a.priceType === 'youth' ? 'youth' : 'adult'),
  }))
}

/**
 * Freeze the caller's draft for payment: re-verify prices, check duplicates and
 * capacity, then mark it 'checkout' with a seat hold. Throws GalaError with
 * code 'closed' | 'no_cart' | 'empty' | 'already_registered' | 'full'.
 */
export async function beginCheckout(ev: GalaEventRow, caller: GalaCaller): Promise<FrozenCheckout> {
  const { openCart, expired } = await findRegistration(ev.id, caller)
  if (!openCart || !['draft', 'waitlist'].includes(openCart.status)) {
    if (expired || ev.status === 'closed') {
      throw new GalaError(409, { en: 'Registration is closed.', zh: '报名已截止。' }, 'closed')
    }
    throw new GalaError(409, { en: 'There is no saved registration to pay for.', zh: '没有可付款的报名草稿。' }, 'no_cart')
  }
  // Open registration, or a late check-in: a draft created before the soft close.
  if (!canPayOrder(ev, openCart)) {
    throw new GalaError(409, { en: 'Registration is closed.', zh: '报名已截止。' }, 'closed')
  }
  if (!openCart.email) throw new GalaError(400, { en: 'An email address is required before paying.', zh: '付款前请填写邮箱。' }, 'no_email')

  const attendees = await repriceAttendees(ev, await getAttendees(openCart.orderId))
  if (!attendees.length && openCart.donation <= 0) {
    throw new GalaError(400, { en: 'Add at least one attendee before paying.', zh: '付款前请至少添加一位出席者。' }, 'empty')
  }

  if (!ev.isTest) assertNoDuplicatesInCart(attendees)

  // An edit of a paid registration pays only the difference (no fee). An edit
  // that is even or ends in a refund is settled by settleChange() instead.
  const removed = openCart.parentOrderId != null ? await getRemovals(openCart.orderId) : []
  const change = changeTotals(attendees, removed, openCart.donation)
  if (removed.length && change.kind !== 'pay') {
    throw new GalaError(409, { en: 'This change needs no payment — confirm it instead.', zh: '此修改无需付款，请直接确认。' }, 'no_payment_needed')
  }
  const totals = removed.length
    ? { ticketTotal: change.addTotal, total: change.charge }
    : cartTotals(attendees, openCart.donation)
  const conn = await pool.getConnection()
  try {
    await conn.beginTransaction()
    await lockGalaEvent(conn, ev.id)
    // One person, one seat (real events) — checked under the event lock so two
    // simultaneous checkouts naming the same person cannot both pass.
    if (!ev.isTest) {
      try {
        await assertNotAlreadyRegistered(ev.id, attendees, openCart.orderId, conn)
      } catch (err) {
        await conn.rollback()
        throw err
      }
    }
    const taken = await countSeatsTaken(conn, ev.id, openCart.orderId)
    // Removed guests still hold their seats until this payment books, so an
    // even swap in a full event still fits.
    if (taken - removed.length + attendees.length > ev.capacity) {
      await conn.rollback()
      const left = Math.max(0, ev.capacity - taken)
      throw new GalaError(409, { en: `Only ${left} seat(s) left.`, zh: `名额不足，仅剩 ${left} 个。` }, 'full')
    }
    for (const a of attendees) {
      await conn.execute(
        'UPDATE gala_attendees SET price_type = ?, price = ? WHERE order_id = ? AND position = ?',
        [a.priceType, a.price, openCart.orderId, a.position])
    }
    await conn.execute(
      `UPDATE gala_orders
          SET status = 'checkout', ticket_total = ?, credit_amount = ?, total = ?, stripe_session_id = NULL,
              checkout_expires_at = UTC_TIMESTAMP() + INTERVAL ${CHECKOUT_HOLD_MINUTES} MINUTE
        WHERE order_id = ?`,
      [totals.ticketTotal, removed.length ? change.creditUsed : 0, totals.total, openCart.orderId])
    await conn.commit()
  } catch (err) {
    if (!(err instanceof GalaError)) await conn.rollback()
    throw err
  } finally {
    conn.release()
  }

  const order = await getOrder(openCart.orderId)
  return { order: order!, attendees, credit: removed.length ? change.creditUsed : 0, removedCount: removed.length }
}

/** Record the Stripe session that now carries this hold. */
export async function attachCheckoutSession(orderId: string, sessionId: string): Promise<void> {
  await pool.execute(
    `UPDATE gala_orders SET stripe_session_id = ? WHERE order_id = ? AND status = 'checkout'`,
    [sessionId, orderId])
}

/**
 * Return a checkout to an editable draft and release its seats. Callers must
 * first make sure Stripe can no longer complete the session (expire it), or a
 * payment could land on an order that was meanwhile edited.
 */
export async function releaseCheckout(orderId: string): Promise<void> {
  await pool.execute(
    `UPDATE gala_orders
        SET status = IF(waitlisted_at IS NULL, 'draft', 'waitlist'),
            stripe_session_id = NULL, checkout_expires_at = NULL
      WHERE order_id = ? AND status = 'checkout'`,
    [orderId])
}

/** Event full: park the draft on the waitlist. No money is taken. */
export async function joinWaitlist(ev: GalaEventRow, caller: GalaCaller): Promise<GalaOrderRow> {
  const { openCart } = await findRegistration(ev.id, caller)
  if (!openCart || openCart.status !== 'draft') {
    throw new GalaError(409, { en: 'There is no saved registration to put on the waitlist.', zh: '没有可加入候补名单的报名草稿。' }, 'no_cart')
  }
  await pool.execute(
    `UPDATE gala_orders SET status = 'waitlist', waitlisted_at = UTC_TIMESTAMP()
      WHERE order_id = ? AND status = 'draft'`,
    [openCart.orderId])
  return (await getOrder(openCart.orderId))!
}
