// POST /api/gala/[slug]/test-pay — TEST-RUN events only: the "Pay" step,
// simulated. Runs the same checks as a real checkout (prices re-verified,
// duplicate members, capacity), then marks the order paid WITHOUT Stripe and
// without writing any payments or ledger rows. Confirmation mail goes out with
// a [TEST] subject and banner. Returns 404 for a real event.
import { NextResponse } from 'next/server'
import { assertTestEvent, beginCheckout, completeTestOrder, getGalaEvent } from '@/lib/db/gala'
import { buildCartResponse } from '@/lib/gala/cart-response'
import { sendGalaPaidEmails } from '@/lib/gala/notify'
import { getCaller, withGala } from '@/lib/gala/route-helpers'
import { settleIfNoPayment } from '@/lib/gala/settle'

export const dynamic = 'force-dynamic'

export const POST = withGala(async (req: Request, { params }: { params: { slug: string } }) => {
  const ev = await getGalaEvent(params.slug)
  assertTestEvent(ev)
  const caller = await getCaller(req)

  const settled = await settleIfNoPayment(ev, caller)
  if (settled) return NextResponse.json(settled)

  const frozen = await beginCheckout(ev, caller)
  await completeTestOrder(ev, frozen.order.orderId)
  await sendGalaPaidEmails(frozen.order.orderId, false)

  return NextResponse.json({ ok: true, ...(await buildCartResponse(ev, caller)) })
})
