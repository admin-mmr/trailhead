// POST /api/admin/gala/[slug]/refund-retry { id } — admin only.
// Re-sends a FAILED gala refund to Stripe. Stripe is checked first, so a
// refund that actually went through earlier is only marked, never repeated.
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { requireAdmin } from '@/lib/auth/admin'
import { getGalaEventForAdmin } from '@/lib/db/gala'
import { adminEventPayload } from '@/lib/gala/admin-payload'
import { retryRefund } from '@/lib/gala/refunds'
import { withGala } from '@/lib/gala/route-helpers'

export const dynamic = 'force-dynamic'

export const POST = withGala(async (req: Request, { params }: { params: { slug: string } }) => {
  await requireAdmin()
  const parsed = z.object({ id: z.number().int().positive() }).safeParse(await req.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ ok: false, error: 'Invalid refund id', errorZh: '退款编号有误' }, { status: 400 })
  const ev = await getGalaEventForAdmin(params.slug)
  const row = await retryRefund(parsed.data.id, ev.id)
  return NextResponse.json({ ok: true, retried: row, ...(await adminEventPayload(params.slug)) })
})
