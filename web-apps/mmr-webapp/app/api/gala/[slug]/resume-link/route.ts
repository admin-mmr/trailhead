// POST /api/gala/[slug]/resume-link — re-send the "continue registration" link
// to the email on an anonymous cart. Needs the token already (so it can only
// re-send to the cart's own address) and is throttled per address.
import { NextResponse } from 'next/server'
import { GalaError, findRegistration, getGalaEvent } from '@/lib/db/gala'
import { sendResumeLink } from '@/lib/gala/notify'
import { getCaller, withGala } from '@/lib/gala/route-helpers'

export const dynamic = 'force-dynamic'

export const POST = withGala(async (req: Request, { params }: { params: { slug: string } }) => {
  const ev = await getGalaEvent(params.slug)
  const caller = await getCaller(req)
  if (caller.memberId || !caller.token) {
    throw new GalaError(400, { en: 'Signed-in members can always come back to this page.', zh: '已登录的会员可随时回到此页面继续。' }, 'not_anonymous')
  }
  const { root } = await findRegistration(ev.id, caller)
  if (!root?.email) throw new GalaError(404, { en: 'Registration not found.', zh: '找不到此报名。' }, 'no_cart')
  const sent = await sendResumeLink(ev, root, caller.token)
  return NextResponse.json({ ok: true, sent })
})
