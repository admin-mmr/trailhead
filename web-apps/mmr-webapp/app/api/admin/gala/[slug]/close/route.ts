// POST /api/admin/gala/[slug]/close — admin only
//   { mode: 'soft', remind?: boolean }
//       Close to NEW registrations now. Drafts created before now can still
//       be finished and paid (late check-in). With remind: true, every such
//       unpaid draft is emailed "please pay to confirm".
//   { mode: 'hard' }
//       Close completely. Open Stripe payment pages are cancelled and every
//       unpaid order becomes 'expired' — none can be paid any more.
// Returns what happened plus the refreshed admin payload.
import { revalidatePath, revalidateTag } from 'next/cache'
import { OPEN_REGISTRATIONS_TAG } from '@/lib/db/gala/listing'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { requireAdmin } from '@/lib/auth/admin'
import { getGalaEventForAdmin, softCloseNow } from '@/lib/db/gala'
import { hardCloseRegistration, sendPayReminders } from '@/lib/gala/admin-actions'
import { withGala } from '@/lib/gala/route-helpers'
import { adminEventPayload } from '@/lib/gala/admin-payload'

export const dynamic = 'force-dynamic'

const Body = z.object({ mode: z.enum(['soft', 'hard']), remind: z.boolean().optional() })

export const POST = withGala(async (req: Request, { params }: { params: { slug: string } }) => {
  await requireAdmin()
  const parsed = Body.safeParse(await req.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: 'Invalid request', errorZh: '请求格式有误' }, { status: 400 })
  }
  const ev = await getGalaEventForAdmin(params.slug)

  if (parsed.data.mode === 'hard') {
    const hard = await hardCloseRegistration(ev)
    { revalidatePath('/'); revalidateTag(OPEN_REGISTRATIONS_TAG) } // drop the home page's "Event registration" link now
    return NextResponse.json({ ok: true, hard, ...(await adminEventPayload(params.slug)) })
  }

  await softCloseNow(ev)
  { revalidatePath('/'); revalidateTag(OPEN_REGISTRATIONS_TAG) }
  // Re-read: the reminder wording and eligibility depend on the new close time.
  const closed = await getGalaEventForAdmin(params.slug)
  const reminders = parsed.data.remind ? await sendPayReminders(closed) : null
  return NextResponse.json({ ok: true, reminders, ...(await adminEventPayload(params.slug)) })
})
