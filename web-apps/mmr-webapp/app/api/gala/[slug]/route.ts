// GET /api/gala/[slug] — public event info: date, prices, seats left, open/closed.
import { NextResponse } from 'next/server'
import { getPublicEvent } from '@/lib/db/gala'
import { withGala } from '@/lib/gala/route-helpers'

export const dynamic = 'force-dynamic'

export const GET = withGala(async (_req: Request, { params }: { params: { slug: string } }) => {
  return NextResponse.json({ ok: true, event: await getPublicEvent(params.slug) })
})
