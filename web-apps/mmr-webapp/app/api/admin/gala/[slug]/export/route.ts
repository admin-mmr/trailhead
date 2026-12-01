// GET /api/admin/gala/[slug]/export — admin only. CSV of PAID attendees, one
// row per person (name tags, seating, door check-in). Opens in Excel with the
// Chinese names intact (UTF-8 BOM).
import { requireAdmin } from '@/lib/auth/admin'
import { getGalaEventForAdmin } from '@/lib/db/gala'
import { paidAttendeesCsv } from '@/lib/gala/admin-actions'
import { withGala } from '@/lib/gala/route-helpers'

export const dynamic = 'force-dynamic'

export const GET = withGala(async (_req: Request, { params }: { params: { slug: string } }) => {
  await requireAdmin()
  const ev = await getGalaEventForAdmin(params.slug)
  const csv = await paidAttendeesCsv(ev)
  return new Response(csv, {
    headers: {
      'Content-Type':        'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${ev.slug}-attendees.csv"`,
      'Cache-Control':       'no-store',
    },
  })
})
