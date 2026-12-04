// POST /api/gala/[slug]/cancel — cancel a PAID registration, or remove guests.
//   body { all: true }                                   → everyone (registrant + guests)
//   body { attendees: [{ orderId, position }, …] }       → those guests only
// Allowed only until gala_events.cancel_deadline (NULL = off). Tickets are
// refunded to the card minus GALA_REFUND_FEE ($5) per cancellation; the extra
// contribution is kept. Seats are freed in the DB first, then Stripe is asked
// (lib/gala/refunds.ts); a Stripe failure is recorded and retried by an admin.
// Identity: session cookie, else x-gala-token — never the body.
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { cancelRegistration, findRegistration, getGalaEvent } from '@/lib/db/gala'
import type { GalaCancelResult } from '@/lib/gala-shared'
import { buildCartResponse } from '@/lib/gala/cart-response'
import { sendGalaCancellationEmail } from '@/lib/gala/notify'
import { sendRefunds } from '@/lib/gala/refunds'
import { getCaller, withGala } from '@/lib/gala/route-helpers'
import { reopenCheckout } from '@/lib/gala/stripe'

export const dynamic = 'force-dynamic'

const Body = z.union([
  z.object({ all: z.literal(true) }),
  z.object({
    all: z.literal(false).optional(),
    attendees: z.array(z.object({
      orderId:  z.string().regex(/^GALA-[A-Z0-9]{8}$/),
      position: z.number().int().min(0).max(100),
    })).min(1).max(50),
  }),
])

export const POST = withGala(async (req: Request, { params }: { params: { slug: string } }) => {
  const parsed = Body.safeParse(await req.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: 'Choose who to cancel.', errorZh: '请选择要取消的人。' }, { status: 400 })
  }
  const ev = await getGalaEvent(params.slug)
  const caller = await getCaller(req)

  // An unfinished top-up payment page must not survive a cancellation.
  const { openCart } = await findRegistration(ev.id, caller)
  if (openCart?.status === 'checkout' && !ev.isTest) await reopenCheckout(openCart)

  const outcome = await cancelRegistration(ev, caller, parsed.data)
  const refunds = await sendRefunds(outcome.pendingRefundIds)
  const status: GalaCancelResult['status'] =
    refunds.some(r => r.status === 'failed') ? 'failed'
      : refunds.some(r => r.status === 'pending') ? 'pending'
      : outcome.status === 'pending' ? 'succeeded' : outcome.status
  await sendGalaCancellationEmail(ev, outcome)

  const cancellation: GalaCancelResult = {
    people: outcome.people, gross: outcome.gross, fee: outcome.fee, refund: outcome.refund, status, all: outcome.all,
  }
  return NextResponse.json({ ok: true, cancellation, ...(await buildCartResponse(ev, caller)) })
})
