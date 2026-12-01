// ============================================================
// lib/db/gala/cart-write.ts — save / delete the caller's draft cart
//
// Saving never takes money and never holds seats; it only records what the
// caller has typed so they can come back later. Prices are recomputed from the
// event row and fresh member checks on EVERY save, and again at checkout.
// ============================================================

import type { MemberCheck, CartInput } from '@/lib/gala-shared'
import { priceFor } from '@/lib/gala-shared'
import { pool } from '@/lib/db/connection'
import { checkMembers, getSessionMemberProfile, type MemberClaim } from './members'
import {
  countPaidGuests, findRegistration, getAttendees, getOrder, hashToken,
  newOrderId, newResumeToken, toCartView,
} from './cart-read'
import { GalaError, type GalaAttendeeRow, type GalaCaller, type GalaEventRow } from './types'
import type { GalaCartView } from '@/lib/gala-shared'

export interface SaveCartResult {
  cart:         GalaCartView
  /** raw token, returned once when an anonymous registration is created */
  resumeToken?: string
  created:      boolean
}

export async function saveCart(ev: GalaEventRow, caller: GalaCaller, input: CartInput): Promise<SaveCartResult> {
  const reg = await findRegistration(ev.id, caller)
  const open = reg.openCart
  if (open?.status === 'checkout') {
    // The route reopens a checkout (expiring the Stripe session) before saving.
    throw new GalaError(409, 'A payment is in progress for this registration.', 'in_checkout')
  }

  const isTopUp = reg.root?.status === 'paid'
  const paidGuests = isTopUp ? await countPaidGuests(reg.paidOrders) : 0
  if (paidGuests + input.guests.length > ev.maxGuests) {
    throw new GalaError(400, `You can bring at most ${ev.maxGuests} guests in total.`, 'too_many_guests')
  }
  if (isTopUp && input.guests.length === 0 && input.donation <= 0) {
    throw new GalaError(400, 'Add at least one guest or a contribution.', 'empty_topup')
  }

  // ── Registrant: from the session when signed in, from the form otherwise ──
  let contact = {
    firstName: input.firstName.trim(), lastName: input.lastName.trim(),
    email: input.email.trim(), wechatId: input.wechatId?.trim() || null,
  }
  let registrantClaim: MemberClaim = { memberId: input.memberId, lastName: contact.lastName }
  if (caller.memberId) {
    const me = await getSessionMemberProfile(caller.memberId)
    if (!me) throw new GalaError(401, 'Your session is no longer valid. Please sign in again.')
    contact = {
      firstName: me.firstName || contact.firstName, lastName: me.lastName || contact.lastName,
      email: contact.email || me.email, wechatId: contact.wechatId ?? me.wechatId,
    }
    registrantClaim = { memberId: me.memberId, lastName: me.lastName }
  }

  // ── Attendees (registrant first, unless this is a top-up) + member checks ──
  const people = [
    ...(isTopUp ? [] : [{ firstName: contact.firstName, lastName: contact.lastName, claim: registrantClaim, isRegistrant: true }]),
    ...input.guests.map(g => ({
      firstName: g.firstName.trim(), lastName: g.lastName.trim(),
      claim: { memberId: g.memberId, lastName: g.lastName } as MemberClaim, isRegistrant: false,
    })),
  ]
  const results = await checkMembers(people.map(p => p.claim))

  const seen = new Set<string>()
  for (const r of results) {
    if (!r.memberId) continue
    if (seen.has(r.memberId)) {
      throw new GalaError(400, `Member ${r.memberId} is listed more than once.`, 'duplicate_member')
    }
    seen.add(r.memberId)
  }

  const prices = { member: ev.memberPrice, nonmember: ev.nonmemberPrice }
  const attendees: GalaAttendeeRow[] = people.map((p, i) => ({
    position: i + 1, isRegistrant: p.isRegistrant, firstName: p.firstName, lastName: p.lastName,
    memberId: results[i].memberId, ...priceFor(results[i].check, prices),
  }))
  const checks: MemberCheck[] = results.map(r => r.check)

  // ── Write ────────────────────────────────────────────────────────────────
  let orderId = open?.orderId ?? null
  let resumeToken: string | undefined
  const conn = await pool.getConnection()
  try {
    await conn.beginTransaction()
    if (!orderId) {
      orderId = newOrderId()
      const needsToken = !caller.memberId && !isTopUp
      if (needsToken) resumeToken = newResumeToken()
      await conn.execute(
        `INSERT INTO gala_orders
           (order_id, event_id, parent_order_id, owner_member_id, resume_token_hash, status,
            first_name, last_name, email, wechat_id, team, donation_amount)
         VALUES (?, ?, ?, ?, ?, 'draft', ?, ?, ?, ?, ?, ?)`,
        [orderId, ev.id, isTopUp ? reg.root!.orderId : null, caller.memberId,
         resumeToken ? hashToken(resumeToken) : null,
         contact.firstName, contact.lastName, contact.email, contact.wechatId,
         input.team ?? null, input.donation])
    } else {
      await conn.execute(
        `UPDATE gala_orders
            SET first_name = ?, last_name = ?, email = ?, wechat_id = ?, team = ?, donation_amount = ?
          WHERE order_id = ? AND status IN ('draft','waitlist')`,
        [contact.firstName, contact.lastName, contact.email, contact.wechatId,
         input.team ?? null, input.donation, orderId])
      await conn.execute('DELETE FROM gala_attendees WHERE order_id = ?', [orderId])
    }
    for (const a of attendees) {
      await conn.execute(
        `INSERT INTO gala_attendees
           (order_id, position, is_registrant, first_name, last_name, member_id, price_type, price)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [orderId, a.position, a.isRegistrant ? 1 : 0, a.firstName, a.lastName, a.memberId, a.priceType, a.price])
    }
    await conn.commit()
  } catch (err) {
    await conn.rollback()
    throw err
  } finally {
    conn.release()
  }

  const saved = await getOrder(orderId)
  if (!saved) throw new Error(`gala order ${orderId} vanished after save`)
  return { cart: toCartView(saved, await getAttendees(orderId), checks), resumeToken, created: !open }
}

/** Delete the open draft. A live checkout must be reopened first; paid orders are never deleted. */
export async function deleteCart(ev: GalaEventRow, caller: GalaCaller): Promise<boolean> {
  const { openCart } = await findRegistration(ev.id, caller)
  if (!openCart) return false
  if (openCart.status === 'checkout') {
    throw new GalaError(409, 'A payment is in progress for this registration.', 'in_checkout')
  }
  const [res] = await pool.execute(
    `DELETE FROM gala_orders WHERE order_id = ? AND status IN ('draft','waitlist')`, [openCart.orderId])
  return Number((res as { affectedRows?: number }).affectedRows ?? 0) > 0
}
