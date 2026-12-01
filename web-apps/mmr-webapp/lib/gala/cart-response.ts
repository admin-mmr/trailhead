// ============================================================
// lib/gala/cart-response.ts — build the one payload every cart route returns
// ============================================================

import { pool } from '@/lib/db/connection'
import {
  canPayOrder, countSeatsTaken, findRegistration, getAttendees, getSessionMemberProfile, toCartView,
  toPaidView, toPublicEvent, type GalaCaller, type GalaEventRow,
} from '@/lib/db/gala'
import type { GalaCartResponse, GalaCartView } from '@/lib/gala-shared'

export async function buildCartResponse(
  ev: GalaEventRow,
  caller: GalaCaller,
  opts: { cart?: GalaCartView; resumeToken?: string } = {}
): Promise<GalaCartResponse> {
  const reg = await findRegistration(ev.id, caller)
  const cart = opts.cart
    ?? (reg.openCart
      ? toCartView(reg.openCart, await getAttendees(reg.openCart.orderId), { canPay: canPayOrder(ev, reg.openCart) })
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
    ...(opts.resumeToken ? { resumeToken: opts.resumeToken } : {}),
  }
}
