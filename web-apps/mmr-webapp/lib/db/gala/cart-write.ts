// ============================================================
// lib/db/gala/cart-write.ts — save / delete the caller's draft cart
//
// Saving never takes money and never holds seats; it only records what the
// caller has typed so they can come back later. Prices are recomputed from the
// event row and fresh member checks on EVERY save, and again at checkout.
// ============================================================

import type { MemberCheck, CartInput } from '@/lib/gala-shared'
import { changeTotals, priceFor } from '@/lib/gala-shared'
import { pool } from '@/lib/db/connection'
import { assertNotAlreadyRegistered, assertNoDuplicatesInCart, checkMembers, getSessionMemberProfile, type MemberClaim } from './members'
import { addOrderToken, countPaidGuests, findRegistration, getAttendees, getOrder, newOrderId, toCartView } from './cart-read'
import { canCancelNow, canPayOrder, isRegistrationOpen } from './event'
import { removalViews, resolveRemovals, saveRemovals } from './change'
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
    throw new GalaError(409, { en: 'A payment is in progress for this registration.', zh: '此报名有一笔付款正在进行中。' }, 'in_checkout')
  }
  const isTopUp = reg.root?.status === 'paid'
  const removeKeys = input.removeGuests ?? []
  if (removeKeys.length && !isTopUp) {
    throw new GalaError(400, { en: 'Guests can only be removed from a paid registration.', zh: '只能从已付款的报名中删除来宾。' }, 'bad_selection')
  }
  const removals = isTopUp ? await resolveRemovals(reg.root!.orderId, removeKeys) : []
  // Removing only (nothing added) needs cancellations open, not registration.
  const removalOnly = removals.length > 0 && input.guests.length === 0 && input.donation <= 0
  if (removalOnly) {
    if (!canCancelNow(ev)) {
      throw new GalaError(403, { en: 'Cancellations are not available for this event right now.', zh: '本活动目前不接受取消报名。' }, 'cancel_closed')
    }
  } else if (open ? !canPayOrder(ev, open) : !isRegistrationOpen(ev)) {
    // A new registration needs registration open. An existing draft may still be
    // edited after a SOFT close if it was created before it (late check-in).
    throw new GalaError(409, { en: 'Registration is closed.', zh: '报名已截止。' }, 'closed')
  }

  const paidGuests = isTopUp ? await countPaidGuests(reg.paidOrders) : 0
  if (paidGuests - removals.length + input.guests.length > ev.maxGuests) {
    throw new GalaError(400, { en: `You can bring at most ${ev.maxGuests} guests in total.`, zh: `最多可带 ${ev.maxGuests} 位亲属朋友。` }, 'too_many_guests')
  }
  if (isTopUp && input.guests.length === 0 && input.donation <= 0 && !removals.length) {
    throw new GalaError(400, { en: 'Add or remove at least one guest, or add a contribution.', zh: '请至少追加或删除一位来宾，或填写捐款金额。' }, 'empty_topup')
  }

  // ── Registrant: from the session when signed in, from the form otherwise ──
  let contact = {
    firstName: input.firstName.trim(), lastName: input.lastName.trim(),
    email: input.email.trim(), wechatId: input.wechatId?.trim() || null,
  }
  let registrantClaim: MemberClaim = { memberId: input.memberId, lastName: contact.lastName }
  if (caller.memberId) {
    const me = await getSessionMemberProfile(caller.memberId)
    if (!me) throw new GalaError(401, { en: 'Your session is no longer valid. Please sign in again.', zh: '登录已失效，请重新登录。' })
    contact = {
      firstName: me.firstName || contact.firstName, lastName: me.lastName || contact.lastName,
      email: contact.email || me.email, wechatId: contact.wechatId ?? me.wechatId,
    }
    registrantClaim = { memberId: me.memberId, lastName: me.lastName }
  }

  // ── Attendees (registrant first, unless this is a top-up) + member checks ──
  const people = [
    ...(isTopUp ? [] : [{ firstName: contact.firstName, lastName: contact.lastName, email: null as string | null,
                          claim: registrantClaim, isRegistrant: true }]),
    ...input.guests.map(g => ({
      firstName: g.firstName.trim(), lastName: g.lastName.trim(), email: g.email?.trim() || null,
      claim: { memberId: g.memberId, lastName: g.lastName } as MemberClaim, isRegistrant: false,
    })),
  ]
  const results = await checkMembers(people.map(p => p.claim))

  // One person, one seat — on the real event only (testers may repeat names).
  if (!ev.isTest) {
    const keyed = people.map((p, i) => ({ firstName: p.firstName, lastName: p.lastName, memberId: results[i].memberId }))
    assertNoDuplicatesInCart(keyed)
    await assertNotAlreadyRegistered(ev.id, keyed, open?.orderId ?? '')
  }

  const prices = { member: ev.memberPrice, nonmember: ev.nonmemberPrice }
  const attendees: GalaAttendeeRow[] = people.map((p, i) => ({
    position: i + 1, isRegistrant: p.isRegistrant, firstName: p.firstName, lastName: p.lastName, email: p.email,
    memberId: results[i].memberId, ...priceFor(results[i].check, prices),
  }))
  const checks: MemberCheck[] = results.map(r => r.check)

  // An edit that ends in a refund: allowed only before the cancel deadline,
  // and without a donation (that would be paid out of the refund).
  if (isTopUp && removals.length) {
    const plan = changeTotals(attendees, removals, input.donation)
    if (plan.kind === 'refund' && input.donation > 0) {
      throw new GalaError(400, {
        en: 'This change gives you a refund, so a contribution can’t be added in the same change. Add it separately.',
        zh: '此次修改会产生退款，无法同时捐款。请另行捐款。',
      }, 'donation_with_refund')
    }
    if (plan.kind === 'refund' && !canCancelNow(ev)) {
      throw new GalaError(403, {
        en: 'Refunds are not available for this event right now — keep the number of guests even or add guests.',
        zh: '本活动目前不接受退款——请保持人数不变或追加来宾。',
      }, 'cancel_closed')
    }
  }

  // ── Write ────────────────────────────────────────────────────────────────
  let orderId = open?.orderId ?? null
  let resumeToken: string | undefined
  const conn = await pool.getConnection()
  try {
    await conn.beginTransaction()
    if (!orderId) {
      orderId = newOrderId()
      await conn.execute(
        `INSERT INTO gala_orders
           (order_id, event_id, parent_order_id, owner_member_id, status,
            first_name, last_name, email, wechat_id, team, donation_amount)
         VALUES (?, ?, ?, ?, 'draft', ?, ?, ?, ?, ?, ?)`,
        [orderId, ev.id, isTopUp ? reg.root!.orderId : null, caller.memberId,
         contact.firstName, contact.lastName, contact.email, contact.wechatId,
         input.team ?? null, input.donation])
      if (!caller.memberId && !isTopUp) resumeToken = await addOrderToken(orderId, 'resume', conn)
    } else {
      await conn.execute(
        `UPDATE gala_orders
            SET first_name = ?, last_name = ?, email = ?, wechat_id = ?, team = ?, donation_amount = ?
          WHERE order_id = ? AND status IN ('draft','waitlist')`,
        [contact.firstName, contact.lastName, contact.email, contact.wechatId,
         input.team ?? null, input.donation, orderId])
      await conn.execute('DELETE FROM gala_attendees WHERE order_id = ?', [orderId])
    }
    if (isTopUp) await saveRemovals(conn, orderId, removals.map(r => r.attendeeId))
    for (const a of attendees) {
      await conn.execute(
        `INSERT INTO gala_attendees
           (order_id, position, is_registrant, first_name, last_name, email, member_id, price_type, price)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [orderId, a.position, a.isRegistrant ? 1 : 0, a.firstName, a.lastName, a.email, a.memberId, a.priceType, a.price])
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
  return {
    cart: toCartView(saved, await getAttendees(orderId), {
      checks, canPay: removalOnly || canPayOrder(ev, saved), removals: await removalViews(orderId) }),
    resumeToken, created: !open,
  }
}

/** Delete the open draft. A live checkout must be reopened first; paid orders are never deleted. */
export async function deleteCart(ev: GalaEventRow, caller: GalaCaller): Promise<boolean> {
  const { openCart } = await findRegistration(ev.id, caller)
  if (!openCart) return false
  if (openCart.status === 'checkout') {
    throw new GalaError(409, { en: 'A payment is in progress for this registration.', zh: '此报名有一笔付款正在进行中。' }, 'in_checkout')
  }
  const [res] = await pool.execute(
    `DELETE FROM gala_orders WHERE order_id = ? AND status IN ('draft','waitlist')`, [openCart.orderId])
  return Number((res as { affectedRows?: number }).affectedRows ?? 0) > 0
}
