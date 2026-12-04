// ============================================================
// lib/gala/cart-response.ts — build the one payload every cart route returns
// ============================================================

import { pool } from '@/lib/db/connection'
import {
  canCancelNow, canPayOrder, countSeatsTaken, removalViews, findRegistration, getAttendees, getSessionMemberProfile, refundsForRegistration,
  toCartView, toPaidView, toPublicEvent, type GalaCaller, type GalaEventRow, type GalaOrderRow,
} from '@/lib/db/gala'
import type { GalaCartResponse, GalaCartView } from '@/lib/gala-shared'

/** The open cart as the page shows it. A removal-only edit can be confirmed while cancellations are open. */
async function openCartView(ev: GalaEventRow, order: GalaOrderRow): Promise<GalaCartView> {
  const attendees = await getAttendees(order.orderId)
  const removals = await removalViews(order.orderId)
  const removalOnly = removals.length > 0 && attendees.length === 0 && order.donation <= 0
  return toCartView(order, attendees, { canPay: canPayOrder(ev, order) || (removalOnly && canCancelNow(ev)), removals })
}

export async function buildCartResponse(
  ev: GalaEventRow,
  caller: GalaCaller,
  opts: { cart?: GalaCartView; resumeToken?: string } = {}
): Promise<GalaCartResponse> {
  const reg = await findRegistration(ev.id, caller)
  const cart = opts.cart
    ?? (reg.openCart
      ? await openCartView(ev, reg.openCart)
      : null)

  let me: GalaCartResponse['me']
  if (caller.memberId) {
    const p = await getSessionMemberProfile(caller.memberId)
    if (p) {
      me = {
        memberId: p.memberId, firstName: p.firstName, lastName: p.lastName,
        email: p.email, wechatId: p.wechatId, active: p.status === 'active' || p.status === 'lifetime',
      }
    }
  }

  return {
    event:      toPublicEvent(ev, await countSeatsTaken(pool, ev.id)),
    signedIn:   caller.memberId != null,
    me,
    cart,
    paidOrders: await Promise.all(reg.paidOrders.map(toPaidView)),
    expiredOrder: reg.expired,
    refunds:    reg.root?.status === 'paid' ? await refundsForRegistration(reg.root.orderId) : [],
    ...(opts.resumeToken ? { resumeToken: opts.resumeToken } : {}),
  }
}
