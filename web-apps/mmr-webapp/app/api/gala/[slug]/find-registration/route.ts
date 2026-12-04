// POST /api/gala/[slug]/find-registration { email } — "find my registration".
// Non-members have no login; if `email` is a registrant address for this
// event, a fresh private link is emailed to THAT address (throttled).
// The answer is identical whether or not a registration exists, so the form
// can't be used to find out who registered.
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getGalaEvent } from '@/lib/db/gala'
import { GALA_LIMITS } from '@/lib/gala-shared'
import { sendAccessLink } from '@/lib/gala/notify'
import { withGala } from '@/lib/gala/route-helpers'

export const dynamic = 'force-dynamic'

const Body = z.object({ email: z.string().trim().email().max(GALA_LIMITS.emailMax) })

export const POST = withGala(async (req: Request, { params }: { params: { slug: string } }) => {
  const parsed = Body.safeParse(await req.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: 'Please enter a valid email.', errorZh: '请输入有效的邮箱。' }, { status: 400 })
  }
  const ev = await getGalaEvent(params.slug)
  await sendAccessLink(ev, parsed.data.email)
  return NextResponse.json({ ok: true })
})
