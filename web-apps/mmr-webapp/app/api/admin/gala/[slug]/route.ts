// /api/admin/gala/[slug] — admin only
//   GET   event settings + stats + every order (all statuses) + feedback
//   PATCH { closesAt?: ISO, capacity?: int, status?: 'open' | 'draft', cancelDeadline?: ISO | null }
//         cancelDeadline: until when paid registrants may cancel / remove guests
//         (refund minus $5); null turns cancellations off.
//         closesAt moves the SOFT close (extend or bring forward); status
//         'open' reopens after a hard close, 'draft' hides the event page.
//         Hard close is POST …/close { mode: 'hard' } (it must reach Stripe).
import { revalidatePath, revalidateTag } from 'next/cache'
import { OPEN_REGISTRATIONS_TAG } from '@/lib/db/gala/listing'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { requireAdmin } from '@/lib/auth/admin'
import { getGalaEventForAdmin, updateGalaSettings } from '@/lib/db/gala'
import { adminEventPayload } from '@/lib/gala/admin-payload'
import { withGala } from '@/lib/gala/route-helpers'

export const dynamic = 'force-dynamic'

type Ctx = { params: { slug: string } }

export const GET = withGala(async (_req: Request, { params }: Ctx) => {
  await requireAdmin()
  return NextResponse.json({ ok: true, ...(await adminEventPayload(params.slug)) })
})

const Patch = z.object({
  closesAt: z.string().datetime().optional(),
  capacity: z.number().int().min(1).max(5000).optional(),
  status:   z.enum(['open', 'draft']).optional(),
  cancelDeadline: z.string().datetime().nullable().optional(),
})

export const PATCH = withGala(async (req: Request, { params }: Ctx) => {
  await requireAdmin()
  const parsed = Patch.safeParse(await req.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: 'Invalid settings', errorZh: '设置格式有误' }, { status: 400 })
  }
  const ev = await getGalaEventForAdmin(params.slug)
  await updateGalaSettings(ev, parsed.data)
  // The home page caches for an hour; show/hide the "Event registration" link now.
  if (parsed.data.status || parsed.data.closesAt) { revalidatePath('/'); revalidateTag(OPEN_REGISTRATIONS_TAG) }
  return NextResponse.json({ ok: true, ...(await adminEventPayload(params.slug)) })
})
