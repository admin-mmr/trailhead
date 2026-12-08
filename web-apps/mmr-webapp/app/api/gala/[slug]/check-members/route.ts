// POST /api/gala/[slug]/check-members — live member-price check while the form
// is being filled in, so a wrong ID / last name shows its warning (and the
// non-member price) immediately instead of at save time (tester feedback 12-01).
//
// Same check the cart save runs (`checkMembers`): a check result per row, never
// a name or status. Unknown IDs and wrong last names both come back
// 'unverified', so this can't be used to tell which member IDs exist. A row
// whose ID + last name MATCH also gets its gala Team (from `District`) so the
// form can fill it in — someone who already knows both learns only an area.
// Saving and checkout still re-check.
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { checkMembers, getGalaEvent } from '@/lib/db/gala'
import { GALA_LIMITS } from '@/lib/gala-shared'
import { withGala } from '@/lib/gala/route-helpers'

export const dynamic = 'force-dynamic'

const Body = z.object({
  people: z.array(z.object({
    memberId: z.string().trim().max(GALA_LIMITS.memberIdMax).nullish(),
    lastName: z.string().trim().max(GALA_LIMITS.nameMax),
  })).min(1).max(21),
})

export const POST = withGala(async (req: Request, { params }: { params: { slug: string } }) => {
  await getGalaEvent(params.slug)   // 404 for unknown / hidden events
  const parsed = Body.safeParse(await req.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: 'Invalid request.', errorZh: '请求无效。' }, { status: 400 })
  }
  const results = await checkMembers(parsed.data.people.map(p => ({ memberId: p.memberId ?? null, lastName: p.lastName })))
  return NextResponse.json({ ok: true, checks: results.map(r => r.check), teams: results.map(r => r.team || null) })
})
