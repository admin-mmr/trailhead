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
import { cartTotals, priceFor } from '@/lib/gala-shared'
import { countSeatsTaken, isRegistrationOpen, lockGalaEvent } from './event'
import { findAlreadyRegistered } from './members'
import { findRegistration, getAttendees, getOrder } from './cart-read'
import { GalaError, type GalaAttendeeRow, type GalaCaller, type GalaEventRow, type GalaOrderRow } from './types'

/** Minutes a checkout holds its seats. Stripe's minimum session lifetime is 30. */
export const CHECKOUT_HOLD_MINUTES = 31

export interface FrozenCheckout {
  order:     GalaOrderRow
  attendees: GalaAttendeeRow[]
}

/** Re-price stored attendees against members' CURRENT status (a membership may have lapsed since saving). */
async function repriceAttendees(ev: GalaEventRow, attendees: GalaAttendeeRow[]): Promise<GalaAttendeeRow[]> {
  const ids = attendees.map(a => a.memberId).filter(Boolean) as string[]
  const active = new Set<string>()
  if (ids.length) {
    const [rows] = await pool.execute<RowDataPacket[]>(
      `SELECT MemberID FROM members
        WHERE MemberID IN (${ids.map(() => '?').join(',')}) AND Status IN ('active','lifetime')`, ids)
    rows.forEach(r => active.add(String(r.MemberID).toUpperCase()))
  }
  const prices = { member: ev.memberPrice, nonmember: ev.nonmemberPrice }
  return attendees.map(a => ({
    ...a,
    ...priceFor(a.memberId && active.has(a.memberId.toUpperCase()) ? 'member' : 'nonmember', prices),
  }))
}

/**
 * Freeze the caller's draft for payment: re-verify prices, check duplicates and
 * capacity, then mark it 'checkout' with a seat hold. Throws GalaError with
 * code 'closed' | 'no_cart' | 'empty' | 'already_registered' | 'full'.
 */
export async function beginCheckout(ev: GalaEventRow, caller: GalaCaller): Promise<FrozenCheckout> {
  if (!isRegistrationOpen(ev)) throw new GalaError(409, 'Registration is closed.', 'closed')

  const { openCart } = await findRegistration(ev.id, caller)
  if (!openCart || !['draft', 'waitlist'].includes(openCart.status)) {
    throw new GalaError(409, 'There is no saved registration to pay for.', 'no_cart')
  }
  if (!openCart.email) throw new GalaError(400, 'An email address is required before paying.', 'no_email')

  const attendees = await repriceAttendees(ev, await getAttendees(openCart.orderId))
  if (!attendees.length && openCart.donation <= 0) {
    throw new GalaError(400, 'Add at least one attendee before paying.', 'empty')
  }

  const memberIds = attendees.map(a => a.memberId).filter(Boolean) as string[]
  const dupes = await findAlreadyRegistered(ev.id, memberIds, openCart.orderId)
  if (dupes.length) {
    throw new GalaError(409, `Already registered for this event: ${dupes.join(', ')}.`, 'already_registered')
  }

  const totals = cartTotals(attendees, openCart.donation)
  const conn = await pool.getConnection()
  try {
    await conn.beginTransaction()
    await lockGalaEvent(conn, ev.id)
    const taken = await countSeatsTaken(conn, ev.id, openCart.orderId)
    if (taken + attendees.length > ev.capacity) {
      await conn.rollback()
      const left = Math.max(0, ev.capacity - taken)
      throw new GalaError(409, `Only ${left} seat(s) left.`, 'full')
    }
    for (const a of attendees) {
      await conn.execute(
        'UPDATE gala_attendees SET price_type = ?, price = ? WHERE order_id = ? AND position = ?',
        [a.priceType, a.price, openCart.orderId, a.position])
    }
    await conn.execute(
      `UPDATE gala_orders
          SET status = 'checkout', ticket_total = ?, total = ?, stripe_session_id = NULL,
              checkout_expires_at = UTC_TIMESTAMP() + INTERVAL ${CHECKOUT_HOLD_MINUTES} MINUTE
        WHERE order_id = ?`,
      [totals.ticketTotal, totals.total, openCart.orderId])
    await conn.commit()
  } catch (err) {
    if (!(err instanceof GalaError)) await conn.rollback()
    throw err
  } finally {
    conn.release()
  }

  const order = await getOrder(openCart.orderId)
  return { order: order!, attendees }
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
    throw new GalaError(409, 'There is no saved registration to put on the waitlist.', 'no_cart')
  }
  await pool.execute(
    `UPDATE gala_orders SET status = 'waitlist', waitlisted_at = UTC_TIMESTAMP()
      WHERE order_id = ? AND status = 'draft'`,
    [openCart.orderId])
  return (await getOrder(openCart.orderId))!
}
