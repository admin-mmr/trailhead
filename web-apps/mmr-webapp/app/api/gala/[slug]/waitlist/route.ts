// POST /api/gala/[slug]/waitlist — event full: put the saved draft on the waitlist.
// No money is taken; the club contacts waitlisted registrants if seats free up.
import { NextResponse } from 'next/server'
import { getGalaEvent, joinWaitlist } from '@/lib/db/gala'
import { buildCartResponse } from '@/lib/gala/cart-response'
import { getCaller, withGala } from '@/lib/gala/route-helpers'

export const dynamic = 'force-dynamic'

export const POST = withGala(async (req: Request, { params }: { params: { slug: string } }) => {
  const ev = await getGalaEvent(params.slug)
  const caller = await getCaller(req)
  await joinWaitlist(ev, caller)
  return NextResponse.json({ ok: true, ...(await buildCartResponse(ev, caller)) })
})
