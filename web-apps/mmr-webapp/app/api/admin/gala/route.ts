// GET /api/admin/gala — every gala event (real and test, hidden included) with
// headline numbers, for the /admin/gala event switcher. Admin only.
import { NextResponse } from 'next/server'
import type { RowDataPacket } from 'mysql2/promise'
import { requireAdmin } from '@/lib/auth/admin'
import { pool } from '@/lib/db/connection'
import { EVENT_COLUMNS, getGalaStats, rowToEvent, toPublicEvent } from '@/lib/db/gala'
import { withGala } from '@/lib/gala/route-helpers'

export const dynamic = 'force-dynamic'

export const GET = withGala(async () => {
  await requireAdmin()
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT ${EVENT_COLUMNS} FROM gala_events ORDER BY event_date DESC, is_test ASC`)
  const events = await Promise.all(rows.map(async r => {
    const ev = rowToEvent(r)
    const stats = await getGalaStats(ev)
    return { ...toPublicEvent(ev, stats.seatsTaken), status: ev.status, stats }
  }))
  return NextResponse.json({ ok: true, events })
})
