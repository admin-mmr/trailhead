// /api/gala/[slug]/cart — the caller's registration cart.
//   GET    current cart + paid orders (+ prefill for a signed-in member)
//   PUT    save the cart as a draft (creates it on first save). Takes no money,
//          holds no seats. An anonymous first save returns a resume token and
//          emails a "continue" link.
//   DELETE discard the draft. Paid orders are never deleted.
// Identity: session cookie, else the x-gala-token header — never the body.
import { NextResponse } from 'next/server'
import {
  GalaError, deleteCart, findRegistration, getGalaEvent, getOrder, isCartEditable,
  purgeStaleDrafts, saveCart,
} from '@/lib/db/gala'
import { buildCartResponse } from '@/lib/gala/cart-response'
import { sendResumeLink } from '@/lib/gala/notify'
import { getCaller, parseCart, withGala } from '@/lib/gala/route-helpers'
import { reopenCheckout } from '@/lib/gala/stripe'

export const dynamic = 'force-dynamic'

type Ctx = { params: { slug: string } }

export const GET = withGala(async (req: Request, { params }: Ctx) => {
  const ev = await getGalaEvent(params.slug)
  await purgeStaleDrafts(ev)
  const caller = await getCaller(req)
  return NextResponse.json({ ok: true, ...(await buildCartResponse(ev, caller)) })
})

export const PUT = withGala(async (req: Request, { params }: Ctx) => {
  const body = await parseCart(req)
  if (body.error) return body.error

  const ev = await getGalaEvent(params.slug)
  if (!isCartEditable(ev)) throw new GalaError(410, { en: 'This event has already taken place.', zh: '活动已经结束。' }, 'event_over')
  const caller = await getCaller(req)

  // Editing after "Pay" (e.g. back from Stripe): expire the session first.
  const { openCart } = await findRegistration(ev.id, caller)
  if (openCart?.status === 'checkout') await reopenCheckout(openCart)

  const saved = await saveCart(ev, caller, body.data)
  if (saved.resumeToken) {
    const order = await getOrder(saved.cart.orderId)
    if (order) await sendResumeLink(ev, order, saved.resumeToken)
  }
  const caller2 = saved.resumeToken ? { memberId: null, token: saved.resumeToken } : caller
  return NextResponse.json({
    ok: true,
    ...(await buildCartResponse(ev, caller2, { cart: saved.cart, resumeToken: saved.resumeToken })),
  })
})

export const DELETE = withGala(async (req: Request, { params }: Ctx) => {
  const ev = await getGalaEvent(params.slug)
  const caller = await getCaller(req)
  const { openCart } = await findRegistration(ev.id, caller)
  if (openCart?.status === 'checkout') await reopenCheckout(openCart)
  const deleted = await deleteCart(ev, caller)
  return NextResponse.json({ ok: true, deleted })
})
