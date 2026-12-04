// POST /api/gala/[slug]/checkout — freeze the draft, hold seats, open Stripe.
// Returns { url } to redirect to. If a live session already exists for this
// cart, its URL is returned instead of creating a second hold.
// An edit of a paid registration that is even or ends in a refund needs no
// card payment: it is settled at once and the cart payload comes back instead
// ({ settled: true, cancellation }).
// 409 codes: closed | no_cart | already_registered | full | payment_processing
import { NextResponse } from 'next/server'
import { GalaError, beginCheckout, findRegistration, getGalaEvent } from '@/lib/db/gala'
import { getCaller, withGala } from '@/lib/gala/route-helpers'
import { settleIfNoPayment } from '@/lib/gala/settle'
import { createGalaCheckoutSession, liveCheckoutUrl, reopenCheckout } from '@/lib/gala/stripe'

export const dynamic = 'force-dynamic'

export const POST = withGala(async (req: Request, { params }: { params: { slug: string } }) => {
  const ev = await getGalaEvent(params.slug)
  // A test-run event must never open Stripe (its pay step is /test-pay).
  if (ev.isTest) {
    throw new GalaError(409, { en: 'This is a test run — no real payment.', zh: '这是测试版，不进行真实付款。' }, 'test_event')
  }
  const caller = await getCaller(req)

  const { openCart } = await findRegistration(ev.id, caller)
  if (openCart?.status === 'checkout') {
    const url = await liveCheckoutUrl(openCart)
    if (url) return NextResponse.json({ ok: true, url })
    await reopenCheckout(openCart)
  }

  const settled = await settleIfNoPayment(ev, caller)
  if (settled) return NextResponse.json(settled)

  const frozen = await beginCheckout(ev, caller)
  const origin = process.env.NEXT_PUBLIC_APP_URL ?? new URL(req.url).origin
  const url = await createGalaCheckoutSession(ev, frozen, origin)
  return NextResponse.json({ ok: true, url })
})
