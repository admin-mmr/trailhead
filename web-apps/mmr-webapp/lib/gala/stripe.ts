// ============================================================
// lib/gala/stripe.ts — Stripe Checkout for gala orders
//
// The order id is created BEFORE payment and travels in session metadata, so
// the webhook books the payment against the exact order — no reconciliation.
// The club absorbs card fees: the session charges exactly the order total.
// ============================================================

import type Stripe from 'stripe'
import { getStripe } from '@/lib/stripe'
import {
  CHECKOUT_HOLD_MINUTES, GALA_METADATA_KIND, GalaError, attachCheckoutSession, releaseCheckout,
  type FrozenCheckout, type GalaEventRow, type GalaOrderRow,
} from '@/lib/db/gala'
import { toCents } from '@/lib/gala-shared'

function lineItems(ev: GalaEventRow, f: FrozenCheckout): Stripe.Checkout.SessionCreateParams.LineItem[] {
  const items: Stripe.Checkout.SessionCreateParams.LineItem[] = []
  const label = ev.titleZh ? `${ev.titleEn} · ${ev.titleZh}` : ev.titleEn
  const line = (quantity: number, cents: number, name: string) =>
    items.push({ quantity, price_data: { currency: 'usd', unit_amount: cents, product_data: { name: `${label} — ${name}` } } })

  if (f.removedCount > 0) {
    // An edit that also removes guests pays only the ticket DIFFERENCE, as one
    // line (Stripe has no negative line items).
    const diff = toCents(f.order.total ?? 0) - toCents(f.order.donation)
    if (diff > 0) line(1, diff, `change: +${f.attendees.length} / −${f.removedCount} guests 修改来宾（差额）`)
  } else {
    const members = f.attendees.filter(a => a.priceType === 'member').length
    const others  = f.attendees.filter(a => a.priceType === 'nonmember').length
    const youth   = f.attendees.filter(a => a.priceType === 'youth').length
    if (members) line(members, toCents(ev.memberPrice), 'member ticket 会员票')
    if (others)  line(others, toCents(ev.nonmemberPrice), 'non-member ticket 非会员票')
    if (youth)   line(youth, toCents(ev.youthPrice), 'youth ticket (5–17) 青少年票')
  }
  if (f.order.donation > 0) {
    items.push({ quantity: 1, price_data: {
      currency: 'usd', unit_amount: toCents(f.order.donation),
      product_data: { name: `Gala contribution 年会捐款` } } })
  }
  return items
}

/**
 * Create the Stripe session for a frozen order. Line items are priced from the
 * frozen attendee rows, so their sum must equal order.total — checked here so a
 * pricing drift can never send a charge the webhook would then refuse.
 */
export async function createGalaCheckoutSession(
  ev: GalaEventRow, f: FrozenCheckout, origin: string
): Promise<string> {
  const items = lineItems(ev, f)
  const sum = items.reduce((s, i) => s + (i.price_data!.unit_amount! * (i.quantity ?? 1)), 0)
  if (sum !== toCents(f.order.total ?? -1)) {
    await releaseCheckout(f.order.orderId)
    throw new Error(`gala ${f.order.orderId}: line items ${sum} != total ${f.order.total}`)
  }

  try {
    const session = await getStripe().checkout.sessions.create({
      mode: 'payment',
      line_items: items,
      customer_email: f.order.email,
      client_reference_id: f.order.orderId,
      // Stripe's floor is 30 minutes; our seat hold runs one minute longer.
      expires_at: Math.floor(Date.now() / 1000) + (CHECKOUT_HOLD_MINUTES - 1) * 60,
      metadata: {
        paymentType: GALA_METADATA_KIND,
        galaOrderId: f.order.orderId,
        galaSlug:    ev.slug,
        memberID:    f.order.ownerMemberId ?? '',
      },
      payment_intent_data: { description: `${ev.titleEn} · ${f.order.orderId}` },
      success_url: `${origin}/gala/${ev.slug}/done?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url:  `${origin}/gala/${ev.slug}?canceled=1`,
    })
    await attachCheckoutSession(f.order.orderId, session.id)
    if (!session.url) throw new Error('Stripe returned no checkout URL')
    return session.url
  } catch (err) {
    await releaseCheckout(f.order.orderId)
    throw err
  }
}

/** If the order has a still-open Stripe session, its URL — lets "Pay" resume instead of double-holding. */
export async function liveCheckoutUrl(order: GalaOrderRow): Promise<string | null> {
  if (order.status !== 'checkout' || !order.stripeSessionId) return null
  const s = await getStripe().checkout.sessions.retrieve(order.stripeSessionId)
  return s.status === 'open' ? s.url ?? null : null
}

/**
 * Make a 'checkout' order editable again. Stripe is asked to EXPIRE the session
 * first, so it can no longer be paid; only then are the seats released. If the
 * session already completed, the payment is in flight to our webhook and the
 * order must not change — 409.
 */
export async function reopenCheckout(order: GalaOrderRow): Promise<void> {
  if (order.status !== 'checkout') return
  if (order.stripeSessionId) {
    const stripe = getStripe()
    try {
      await stripe.checkout.sessions.expire(order.stripeSessionId)
    } catch {
      const s = await stripe.checkout.sessions.retrieve(order.stripeSessionId)
      if (s.status === 'complete') {
        throw new GalaError(409, { en: 'Your payment is being confirmed — please refresh in a minute.', zh: '您的付款正在确认中，请一分钟后刷新页面。' }, 'payment_processing')
      }
      // already expired → fine to release
    }
  }
  await releaseCheckout(order.orderId)
}
