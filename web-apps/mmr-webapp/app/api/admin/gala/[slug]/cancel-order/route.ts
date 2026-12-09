// POST /api/admin/gala/[slug]/cancel-order — admin only. { orderId }
// Cancels ONE unpaid registration (draft, abandoned/live payment page, or
// waitlist): its Stripe payment page is cancelled first, then the order is
// marked 'expired'. Kept for the record; holds no seat; never reminded.
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { requireAdmin } from '@/lib/auth/admin'
import { getGalaEventForAdmin } from '@/lib/db/gala'
import { cancelPendingOrder } from '@/lib/gala/admin-actions'
import { withGala } from '@/lib/gala/route-helpers'
import { adminEventPayload } from '@/lib/gala/admin-payload'

export const dynamic = 'force-dynamic'

const Body = z.object({ orderId: z.string().trim().min(1).max(40) })

export const POST = withGala(async (req: Request, { params }: { params: { slug: string } }) => {
  await requireAdmin()
  const parsed = Body.safeParse(await req.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: 'Invalid request', errorZh: '请求格式有误' }, { status: 400 })
  }
  const ev = await getGalaEventForAdmin(params.slug)
  await cancelPendingOrder(ev, parsed.data.orderId)
  return NextResponse.json({ ok: true, cancelledOrder: parsed.data.orderId, ...(await adminEventPayload(params.slug)) })
})
