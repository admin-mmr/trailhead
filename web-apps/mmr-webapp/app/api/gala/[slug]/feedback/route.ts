// POST /api/gala/[slug]/feedback — free-text feedback from test-run volunteers.
// TEST-RUN events only (404 otherwise). Stored in gala_feedback; read it in
// the admin Data Browser.
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { FEEDBACK_MAX, assertTestEvent, findRegistration, getGalaEvent, saveFeedback } from '@/lib/db/gala'
import { getCaller, withGala } from '@/lib/gala/route-helpers'

export const dynamic = 'force-dynamic'

const Body = z.object({
  message: z.string().trim().min(1).max(FEEDBACK_MAX),
  name:    z.string().trim().max(100).nullish(),
})

export const POST = withGala(async (req: Request, { params }: { params: { slug: string } }) => {
  const ev = await getGalaEvent(params.slug)
  assertTestEvent(ev)

  const parsed = Body.safeParse(await req.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({
      ok: false,
      error:   `Please write between 1 and ${FEEDBACK_MAX} characters.`,
      errorZh: `反馈内容需为 1–${FEEDBACK_MAX} 个字。`,
    }, { status: 400 })
  }

  // Link feedback to the tester's own order when there is one, so we can see
  // what they had in their cart. Never trust an order id from the body.
  const { openCart, paidOrders } = await findRegistration(ev.id, await getCaller(req))
  const orderId = openCart?.orderId ?? paidOrders[paidOrders.length - 1]?.orderId ?? null

  await saveFeedback(ev, { message: parsed.data.message, name: parsed.data.name, orderId })
  return NextResponse.json({ ok: true })
})
