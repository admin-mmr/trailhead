// GET /api/gala/[slug]/order-status?session_id=cs_… — the Stripe return page
// polls this until the webhook marks the order paid. The Checkout session id
// is unguessable and only ever handed to the payer, so it is the credential;
// the response carries nothing beyond status and a head-count.
import { NextResponse } from 'next/server'
import type { RowDataPacket } from 'mysql2/promise'
import { pool } from '@/lib/db/connection'
import { withGala } from '@/lib/gala/route-helpers'

export const dynamic = 'force-dynamic'

export const GET = withGala(async (req: Request, { params }: { params: { slug: string } }) => {
  const sessionId = new URL(req.url).searchParams.get('session_id') ?? ''
  if (!/^cs_[A-Za-z0-9_]{10,250}$/.test(sessionId)) {
    return NextResponse.json({ ok: false, error: 'Invalid session' }, { status: 400 })
  }
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT o.order_id, o.status, o.email, o.total,
            (SELECT COUNT(*) FROM gala_attendees a WHERE a.order_id = o.order_id) AS attendees
       FROM gala_orders o JOIN gala_events e ON e.id = o.event_id
      WHERE o.stripe_session_id = ? AND e.slug = ? LIMIT 1`,
    [sessionId, params.slug])
  const o = rows[0]
  if (!o) return NextResponse.json({ ok: false, error: 'Order not found' }, { status: 404 })
  return NextResponse.json({
    ok: true, orderId: o.order_id, status: o.status, email: o.email,
    total: Number(o.total), attendees: Number(o.attendees),
  })
})
