// POST /api/admin/gala/[slug]/remind — admin only. { force?: boolean }
// Emails "please pay to confirm" to every unpaid draft that can still be paid.
// Orders reminded in the last 12 hours are skipped unless force is set; at
// most 60 per click (the response says how many remain).
import { NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/auth/admin'
import { getGalaEventForAdmin } from '@/lib/db/gala'
import { sendPayReminders } from '@/lib/gala/admin-actions'
import { withGala } from '@/lib/gala/route-helpers'
import { adminEventPayload } from '@/lib/gala/admin-payload'

export const dynamic = 'force-dynamic'

export const POST = withGala(async (req: Request, { params }: { params: { slug: string } }) => {
  await requireAdmin()
  const body = await req.json().catch(() => ({}))
  const ev = await getGalaEventForAdmin(params.slug)
  const reminders = await sendPayReminders(ev, { force: body?.force === true })
  return NextResponse.json({ ok: true, reminders, ...(await adminEventPayload(params.slug)) })
})
