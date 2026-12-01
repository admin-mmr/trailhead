// POST /api/gala/[slug]/checkout — freeze the draft, hold seats, open Stripe.
// Returns { url } to redirect to. If a live session already exists for this
// cart, its URL is returned instead of creating a second hold.
// 409 codes: closed | no_cart | already_registered | full | payment_processing
import { NextResponse } from 'next/server'
import { beginCheckout, findRegistration, getGalaEvent } from '@/lib/db/gala'
import { getCaller, withGala } from '@/lib/gala/route-helpers'
import { createGalaCheckoutSession, liveCheckoutUrl, reopenCheckout } from '@/lib/gala/stripe'

export const dynamic = 'force-dynamic'

export const POST = withGala(async (req: Request, { params }: { params: { slug: string } }) => {
  const ev = await getGalaEvent(params.slug)
  const caller = await getCaller(req)

  const { openCart } = await findRegistration(ev.id, caller)
  if (openCart?.status === 'checkout') {
    const url = await liveCheckoutUrl(openCart)
    if (url) return NextResponse.json({ ok: true, url })
    await reopenCheckout(openCart)
  }

  const frozen = await beginCheckout(ev, caller)
  const origin = process.env.NEXT_PUBLIC_APP_URL ?? new URL(req.url).origin
  const url = await createGalaCheckoutSession(ev, frozen, origin)
  return NextResponse.json({ ok: true, url })
})
